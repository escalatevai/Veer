import { riskAction, scoreStory } from '../shared/intel';
import { isoMinutesAgo } from '../shared/stats';

export interface EmergingStory {
  group_id: string;
  article_id: string;
  title: string;
  first_outlet: string;
  url: string | null;
  first_ts: string;
  last_ts: string;
  articles_24h: number;
  articles_prev_24h: number;
  articles_3h: number;
  outlets_24h: number;
  languages_24h: number;
  outlets: string[];
  languages: string[];
  sentiment_24h: { positive: number; neutral: number; negative: number; mixed: number; tagged: number };
  timeline_6h: { bucket: string; articles: number }[];
  momentum: number;
  velocity: number;
  spread: number;
  risk: string;
  phase: string;
  why: string[];
  suggested_action: string;
}

interface Row {
  id: string; group_id: string; title: string; outlet_name: string; url: string | null; ts: string;
  language: string; sentiment: string | null;
}

export async function computeEmerging(db: D1Database, wsId: string, now = new Date(), limit = 20): Promise<{ generated_at: string; emerging: EmergingStory[]; note: string }> {
  const since7d = isoMinutesAgo(7 * 24 * 60, now);
  const { results } = await db.prepare(
    `SELECT a.id, a.group_id, a.title, a.outlet_name, a.url, a.ts, a.language, a.sentiment
     FROM articles a WHERE a.workspace_id = ? AND a.ts >= ? ORDER BY a.group_id, a.ts ASC`,
  ).bind(wsId, since7d).all<Row>();

  const byGroup = new Map<string, Row[]>();
  for (const r of results) {
    const arr = byGroup.get(r.group_id) ?? [];
    arr.push(r);
    byGroup.set(r.group_id, arr);
  }

  const t = now.getTime();
  const h = 3600_000;
  // Ignore future-dated rows (beyond 1h skew) so backtests and clock skew stay honest.
  for (const [g, rows] of byGroup) byGroup.set(g, rows.filter((r) => Date.parse(r.ts) <= t + h));
  const stories: EmergingStory[] = [];

  for (const [group_id, rows] of byGroup) {
    const in24 = rows.filter((r) => t - Date.parse(r.ts) <= 24 * h);
    if (!in24.length) continue;
    const prev24 = rows.filter((r) => { const a = t - Date.parse(r.ts); return a > 24 * h && a <= 48 * h; }).length;
    const in3 = in24.filter((r) => t - Date.parse(r.ts) <= 3 * h).length;
    const outlets = [...new Set(in24.map((r) => r.outlet_name))];
    const languages = [...new Set(in24.map((r) => r.language))];
    const sent = { positive: 0, neutral: 0, negative: 0, mixed: 0, tagged: 0 };
    for (const r of in24) if (r.sentiment) { sent.tagged++; (sent as any)[r.sentiment] = ((sent as any)[r.sentiment] ?? 0) + 1; }
    const first = rows[0];

    // 6-hour buckets over last 24h (4 bars) + prior 24h baseline bar is not shown; keep 4.
    const buckets = Array.from({ length: 4 }, (_, i) => {
      const from = t - (24 - i * 6) * h, to = from + 6 * h;
      return { bucket: new Date(from).toISOString(), articles: in24.filter((r) => { const x = Date.parse(r.ts); return x >= from && x < to; }).length };
    });

    const ageHours = Math.max(0, (t - Date.parse(first.ts)) / h);
    const score = scoreStory({
      articles24: in24.length, articlesPrev24: prev24, articles3h: in3,
      outlets24: outlets.length, languages24: languages.length,
      negative: sent.negative, tagged: sent.tagged, ageHours,
    });

    stories.push({
      group_id, article_id: first.id, title: first.title, first_outlet: first.outlet_name, url: first.url,
      first_ts: first.ts, last_ts: rows[rows.length - 1].ts,
      articles_24h: in24.length, articles_prev_24h: prev24, articles_3h: in3,
      outlets_24h: outlets.length, languages_24h: languages.length,
      outlets: outlets.slice(0, 8), languages,
      sentiment_24h: sent, timeline_6h: buckets,
      momentum: score.momentum, velocity: score.velocity, spread: score.spread,
      risk: score.risk, phase: score.phase, why: score.why,
      suggested_action: riskAction(score.risk),
    });
  }

  // Rank: momentum, then spread, then volume. Only stories with real movement surface:
  // momentum 25+ (after thin-story caps) or a high/critical tagged risk. Thin wire pairs
  // (momentum 20 or less) stay out of the list instead of filling it.
  const surfaced = stories.filter((s) => s.momentum >= 25 || s.risk === 'high' || s.risk === 'critical');
  surfaced.sort((a, b) => b.momentum - a.momentum || b.spread - a.spread || b.articles_24h - a.articles_24h);

  return {
    generated_at: now.toISOString(),
    emerging: surfaced.slice(0, limit),
    note: 'Heuristic ranking from captured articles only (last 24h vs prior 24h). Only stories with momentum 25+ (or high/critical tagged risk) are listed. Momentum uses volume, speed and spread across outlets and languages; new stories start at neutral velocity. Risk uses analyst-tagged negative share; untagged stories stay low unless very large and very wide. This is a routing aid, not a prediction.',
  };
}
