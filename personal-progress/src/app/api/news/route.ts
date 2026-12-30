import { todayKey } from "@/lib/journals";
import { dailyNewsEdition } from "@/lib/daily-news-edition";

export const maxDuration = 30;

export async function GET() {
  const date = todayKey();
  return Response.json(await dailyNewsEdition(date), {
    headers: { "Cache-Control": "public, max-age=0, s-maxage=180, stale-while-revalidate=60" },
  });
}
