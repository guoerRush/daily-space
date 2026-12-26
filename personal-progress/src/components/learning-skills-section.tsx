"use client";

import { BookOpen, Check, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useRef, useState, useSyncExternalStore } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  addLearningSkill,
  deleteLearningSkill,
  listLearningSkills,
  setLearningSkillCompleted,
  type LearningSkill,
} from "@/lib/learning-skills";
import { STORAGE_EVENTS, STORAGE_KEYS } from "@/lib/storage-contract";

function subscribe(update: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith(STORAGE_KEYS.learningSkillPrefix)) update();
  };
  window.addEventListener(STORAGE_EVENTS.learningSkillsChanged, update);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(STORAGE_EVENTS.learningSkillsChanged, update);
    window.removeEventListener("storage", onStorage);
  };
}

function skillsSnapshot() {
  return JSON.stringify(listLearningSkills());
}

export function LearningSkillsSection() {
  const snapshot = useSyncExternalStore(subscribe, skillsSnapshot, () => "[]");
  const skills = JSON.parse(snapshot) as LearningSkill[];
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<LearningSkill | null>(null);
  const draftId = useRef<string | null>(null);
  const active = skills.filter((skill) => !skill.completedDate);
  const completed = skills.filter((skill) => skill.completedDate)
    .sort((first, second) => (second.completedDate ?? "").localeCompare(first.completedDate ?? ""));

  async function save(action: () => Promise<void>) {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await action();
    } catch {
      setError("暂时无法保存技能记录，请重试。");
    } finally {
      setSaving(false);
    }
  }

  function renderSkill(skill: LearningSkill) {
    const done = Boolean(skill.completedDate);
    return (
      <li key={skill.id} className="flex items-center gap-3 border border-border bg-background/50 p-3">
        <Button
          type="button"
          variant={done ? "secondary" : "outline"}
          size="icon"
          onClick={() => void save(() => setLearningSkillCompleted(skill.id, !done))}
          aria-label={done ? `撤销「${skill.name}」的完成状态` : `标记「${skill.name}」为已学完`}
          title={done ? "撤销完成" : "标记为已学完"}
          disabled={saving}
        >
          {done ? <RotateCcw /> : <Check />}
        </Button>
        <div className="min-w-0 flex-1">
          <span className="block font-medium break-words">{skill.name}</span>
          {skill.completedDate && (
            <p className="mt-1 text-xs text-muted-foreground">
              完成于 <time dateTime={skill.completedDate}>{skill.completedDate}</time>
            </p>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => { setError(""); setPendingDelete(skill); }}
          aria-label={`删除技能「${skill.name}」`}
          disabled={saving}
        >
          <Trash2 />
        </Button>
      </li>
    );
  }

  return (
    <section id="learning-skills" aria-labelledby="learning-skills-title" className="mt-5 border border-border bg-card p-6">
      <div className="flex items-center gap-2 text-primary">
        <BookOpen size={18} aria-hidden="true" />
        <h2 id="learning-skills-title" className="font-semibold">感兴趣的技能</h2>
      </div>
      <form
        className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center"
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim()) return;
          void save(async () => {
            const id = draftId.current ??= crypto.randomUUID();
            await addLearningSkill(name, id);
            setName("");
            draftId.current = null;
          });
        }}
      >
        <label htmlFor="new-learning-skill" className="sr-only">技能名称</label>
        <input
          id="new-learning-skill"
          value={name}
          onChange={(event) => { setName(event.target.value); draftId.current = null; }}
          placeholder="例如：视频剪辑"
          maxLength={120}
          disabled={saving}
          className="min-w-0 flex-1 border border-input bg-background px-3 py-2 text-sm"
        />
        <Button type="submit" size="lg" disabled={saving || !name.trim()}>
          <Plus data-icon="inline-start" />
          添加技能
        </Button>
      </form>
      {error && !pendingDelete && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      {active.length > 0 && <ul aria-label="待学习技能" className="mt-4 grid gap-2">{active.map(renderSkill)}</ul>}
      {!skills.length && <p className="mt-4 text-sm text-muted-foreground">还没有技能记录。</p>}
      {completed.length > 0 && (
        <details className="mt-4 border-t border-border pt-3">
          <summary className="cursor-pointer text-sm font-medium text-primary">已学完（{completed.length}）</summary>
          <ul className="mt-3 grid gap-2">{completed.map(renderSkill)}</ul>
        </details>
      )}
      <AlertDialog open={Boolean(pendingDelete)} onOpenChange={(open) => { if (!open && !saving) setPendingDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除这项技能？</AlertDialogTitle>
            <AlertDialogDescription>「{pendingDelete?.name}」及其完成日期将一并删除。</AlertDialogDescription>
          </AlertDialogHeader>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>取消</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={saving}
              onClick={() => {
                if (!pendingDelete) return;
                void save(async () => {
                  await deleteLearningSkill(pendingDelete.id);
                  setPendingDelete(null);
                });
              }}
            >
              删除技能
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
