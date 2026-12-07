export type ReviewReminderKind = "weekly" | "monthly";

export function reviewReminderKinds(date: string): ReviewReminderKind[] {
  const current = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(current.getTime())) return [];

  const kinds: ReviewReminderKind[] = [];
  if (current.getUTCDay() === 0) kinds.push("weekly");

  const next = new Date(current);
  next.setUTCDate(next.getUTCDate() + 1);
  if (next.getUTCMonth() !== current.getUTCMonth()) kinds.push("monthly");
  return kinds;
}

export function reviewReminderStorageKey(date: string) {
  return `daily-space:review-reminder:${date}`;
}
