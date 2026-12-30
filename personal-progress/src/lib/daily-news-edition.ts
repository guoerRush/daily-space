import { getEditorialNews } from "@/lib/news-editorial";
import { readPublishedNews } from "@/lib/news-editions";
import { buildNewsBrief, internationalModelUpdates } from "@/lib/news-sources";
import type { NewsBrief, NewsTopic } from "@/lib/news-brief";

export async function dailyNewsEdition(date: string) {
  const stored = await readPublishedNews(date).catch(() => null);
  const published = Boolean(stored);
  if (stored?.items["ChatGPT 模型日志"] || stored?.items["OpenAI / ChatGPT"] || stored?.items.Claude || stored?.items.Gemini) return { brief: stored, published };

  // Also supplement today's already-published edition without replacing its original stories.
  const [base, updates] = await Promise.all([stored ?? getEditorialNews(date) ?? buildNewsBrief(date), internationalModelUpdates()]);
  const order = [...(base.order ?? Object.keys(base.items) as NewsTopic[])];
  const brief: NewsBrief = { ...base, items: { ...base.items }, order };
  const urls = new Set(Object.values(base.items).map((item) => item.url));
  const titles = new Set(Object.values(base.items).map((item) => item.title.trim()));
  for (const [key, story] of Object.entries(updates)) {
    if (urls.has(story.url) || titles.has(story.title.trim())) continue;
    const topic = key as NewsTopic;
    brief.items[topic] = story;
    order.push(topic);
    urls.add(story.url);
    titles.add(story.title.trim());
  }
  return { brief, published };
}
