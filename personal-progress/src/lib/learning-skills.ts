import { browserRecordKeys, browserRecords, flushBrowserRecords } from "@/lib/browser-records";
import { todayKey } from "@/lib/journals";
import { STORAGE_EVENTS, STORAGE_KEYS } from "@/lib/storage-contract";

export type LearningSkill = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  completedDate: string | null;
};

function readSkill(key: string): LearningSkill | null {
  const raw = browserRecords.getItem(key);
  if (!raw) return null;
  try {
    const skill = JSON.parse(raw) as LearningSkill | null;
    return skill && typeof skill.name === "string" && typeof skill.createdAt === "string"
      && key === STORAGE_KEYS.learningSkillPrefix + skill.id ? skill : null;
  } catch {
    return null;
  }
}

export function listLearningSkills() {
  return browserRecordKeys()
    .filter((key) => key.startsWith(STORAGE_KEYS.learningSkillPrefix))
    .map(readSkill)
    .filter((skill) => skill !== null)
    .sort((first, second) => second.createdAt.localeCompare(first.createdAt));
}

async function notifySkillChange() {
  await flushBrowserRecords();
  window.dispatchEvent(new Event(STORAGE_EVENTS.learningSkillsChanged));
}

export async function addLearningSkill(name: string, id: string) {
  const label = name.trim();
  if (!label) return;
  const key = STORAGE_KEYS.learningSkillPrefix + id;
  const now = new Date().toISOString();
  const skill: LearningSkill = { id, name: label, createdAt: now, updatedAt: now, completedDate: null };
  // A repeated save after a storage error uses the same record.
  if (!readSkill(key)) browserRecords.setItem(key, JSON.stringify(skill));
  await notifySkillChange();
}

export async function setLearningSkillCompleted(id: string, completed: boolean) {
  const key = STORAGE_KEYS.learningSkillPrefix + id;
  const skill = readSkill(key);
  if (skill && Boolean(skill.completedDate) !== completed) {
    const now = new Date();
    const next: LearningSkill = {
      ...skill,
      completedDate: completed ? todayKey(now) : null,
      updatedAt: now.toISOString(),
    };
    browserRecords.setItem(key, JSON.stringify(next));
  }
  await notifySkillChange();
}

export async function deleteLearningSkill(id: string) {
  browserRecords.removeItem(STORAGE_KEYS.learningSkillPrefix + id);
  await notifySkillChange();
}
