/* eslint-disable @typescript-eslint/no-require-imports -- Standalone regression check. */
const assert = require("node:assert/strict");
const { loader } = require("./check-storage-regressions.cjs");

async function check() {
  const now = new Date("2026-12-30T03:00:00Z");
  const log = "<h1>2026 年 12 月 20 日</h1><h2>ChatGPT 模型更新</h2><p>面向付费用户推出。</p>";
  const xml = (date, title, url) => `<item><title>${title}</title><link>${url}</link><pubDate>${date}</pubDate><description>产品更新</description></item>`;
  const feed = xml("2026-12-12", "发布 GPT 旧版本", "https://openai.com/index/older") +
    xml("2026-12-31", "发布 GPT 未到日期", "https://openai.com/index/future") +
    xml("2026-12-29", "发布 GPT 更新", "https://openai.com/index/current") +
    xml("2026-12-30", "发布 GPT 仿冒公告", "https://example.org/index/fake");
  const load = loader({}, { fetch: async (url) => {
    if (url.includes("help.openai.com")) return new Response(log);
    if (url.includes("openai.com")) return new Response(feed);
    if (url.includes("platform.claude.com")) return new Response('<h3 id="dec-23">2026 年 12 月 23 日</h3><ul><li id="new-opus" data-note-title="Claude Opus">我们推出了 Claude Opus。</li></ul>');
    throw new Error("one source offline");
  } });
  const additions = await load("@/lib/news-sources").internationalModelUpdates(now);
  assert.equal(additions["OpenAI / ChatGPT"].url, "https://openai.com/index/current");
  assert.equal(additions["ChatGPT 模型日志"].title, "ChatGPT 模型更新");
  assert.ok(additions.Claude.url.endsWith("#new-opus"));
  assert.equal(additions.Gemini, undefined);
  const order = ["中国", "黄金", "AI", "前沿研究", "美国"];
  const old = { date: "2026-12-30", order, items: Object.fromEntries(order.map((topic) => [topic, { title: topic, url: "https://example.org/" + topic }])) };
  const edition = loader({
    "@/lib/news-editions": { readPublishedNews: async () => old },
    "@/lib/news-sources": { internationalModelUpdates: async () => additions, buildNewsBrief: () => { throw Error("unexpected rebuild"); } },
  })("@/lib/daily-news-edition");
  const { brief } = await edition.dailyNewsEdition(old.date);
  assert.deepEqual(brief.order.slice(0, 5), order);
  assert.equal(Object.keys(old.items).length, 5);
  assert.equal(load("@/lib/news-brief").groupedNews(brief).at(-1).stories.length, 3);
  console.log("PASS official feeds, publication window, partial outages, preserved edition and shared grouping");
}
check().catch((error) => { console.error(error); process.exitCode = 1; });
