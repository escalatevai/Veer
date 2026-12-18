import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { requireAuth } from '../auth';
import { isoMinutesAgo } from '../../shared/stats';

export const briefing = new Hono<AppEnv>();
briefing.use('*', requireAuth);

/** 24-hour executive briefing: measured totals with prior-day comparison, mix, top stories, alerts and capture state. */
export async function computeBriefing(db: D1Database, wsId: string, now = new Date()) {
  const since = isoMinutesAgo(24 * 60, now);
  const prevSince = isoMinutesAgo(48 * 60, now);
  const staleBefore = isoMinutesAgo(6 * 60, now);

  const one = async <T,>(sql: string, ...p: unknown[]) => db.prepare(sql).bind(...p).first<T>();
  const all = async <T,>(sql: string, ...p: unknown[]) => (await db.prepare(sql).bind(...p).all<T>()).results;

  const [cur, prev, byLang, byKind, topOutlets, topStories, sent, feedRow, alertRow, alertRows, lastRun] = await Promise.all([
    one<{ articles: number; stories: number; outlets: number }>(
      'SELECT COUNT(*) AS articles, COUNT(DISTINCT group_id) AS stories, COUNT(DISTINCT outlet_name) AS outlets FROM articles WHERE workspace_id = ? AND ts >= ?',
      wsId, since,
    ),
    one<{ articles: number; stories: number }>(
      'SELECT COUNT(*) AS articles, COUNT(DISTINCT group_id) AS stories FROM articles WHERE workspace_id = ? AND ts >= ? AND ts < ?',
      wsId, prevSince, since,
    ),
    all<{ language: string; articles: number; stories: number }>(
      'SELECT language, COUNT(*) AS articles, COUNT(DISTINCT group_id) AS stories FROM articles WHERE workspace_id = ? AND ts >= ? GROUP BY language ORDER BY stories DESC',
      wsId, since,
    ),
    all<{ kind: string; articles: number; stories: number }>(
      'SELECT kind, COUNT(*) AS articles, COUNT(DISTINCT group_id) AS stories FROM articles WHERE workspace_id = ? AND ts >= ? GROUP BY kind ORDER BY stories DESC',
      wsId, since,
    ),
    all<{ outlet: string; kind: string; articles: number; stories: number }>(
      'SELECT outlet_name AS outlet, kind, COUNT(*) AS articles, COUNT(DISTINCT group_id) AS stories FROM articles WHERE workspace_id = ? AND ts >= ? GROUP BY outlet_name, kind ORDER BY articles DESC, outlet LIMIT 8',
      wsId, since,
    ),
    all<{ group_id: string; title: string; first_outlet: string; url: string | null; language: string; first_ts: string; articles: number; outlets: number }>(
      `SELECT r.group_id, r.title, r.outlet_name AS first_outlet, r.url, r.language, r.ts AS first_ts,
              (SELECT COUNT(*) FROM articles x WHERE x.workspace_id = r.workspace_id AND x.group_id = r.group_id AND x.ts >= ?) AS articles,
              (SELECT COUNT(DISTINCT x.outlet_name) FROM articles x WHERE x.workspace_id = r.workspace_id AND x.group_id = r.group_id AND x.ts >= ?) AS outlets
       FROM (
         SELECT a.*, ROW_NUMBER() OVER (PARTITION BY a.group_id ORDER BY a.ts ASC, a.id ASC) AS rn
         FROM articles a WHERE a.workspace_id = ? AND a.ts >= ?
       ) r WHERE r.rn = 1 ORDER BY outlets DESC, articles DESC, r.ts DESC LIMIT 8`,
      since, since, wsId, since,
    ),
    one<{ tagged: number | null; positive: number | null; neutral: number | null; negative: number | null; mixed: number | null }>(
      `SELECT SUM(sentiment IS NOT NULL) AS tagged, SUM(sentiment = 'positive') AS positive, SUM(sentiment = 'neutral') AS neutral,
              SUM(sentiment = 'negative') AS negative, SUM(sentiment = 'mixed') AS mixed
       FROM articles WHERE workspace_id = ? AND ts >= ?`,
      wsId, since,
    ),
    one<{ enabled: number | null; failing: number | null; stale: number | null }>(
      `SELECT SUM(feed_enabled = 1) AS enabled, SUM(feed_enabled = 1 AND feed_consecutive_failures >= 3) AS failing,
              SUM(feed_enabled = 1 AND (feed_last_success_at IS NULL OR feed_last_success_at < ?)) AS stale
       FROM outlets WHERE workspace_id = ?`,
      staleBefore, wsId,
    ),
    one<{ open: number | null; critical: number | null }>(
      `SELECT COUNT(*) AS open, SUM(severity = 'critical') AS critical FROM alerts WHERE workspace_id = ? AND status = 'open'`,
      wsId,
    ),
    all<{ id: string; severity: string; title: string; status: string; triggered_at: string; rule_name: string }>(
      `SELECT id, severity, title, status, triggered_at, rule_name FROM alerts
       WHERE workspace_id = ? AND status IN ('open', 'acknowledged')
       ORDER BY CASE severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, triggered_at DESC LIMIT 6`,
      wsId,
    ),
    one<{ finished_at: string | null; items_new: number | null }>(
      'SELECT finished_at, items_new FROM ingest_runs WHERE workspace_id = ? ORDER BY started_at DESC LIMIT 1',
      wsId,
    ),
  ]);

  return {
    generated_at: now.toISOString(),
    window: { hours: 24, since, until: now.toISOString() },
    totals: { articles: cur?.articles ?? 0, stories: cur?.stories ?? 0, outlets: cur?.outlets ?? 0 },
    previous: { articles: prev?.articles ?? 0, stories: prev?.stories ?? 0 },
    by_language: byLang,
    by_kind: byKind,
    top_outlets: topOutlets,
    top_stories: topStories,
    sentiment: {
      tagged: sent?.tagged ?? 0, positive: sent?.positive ?? 0, neutral: sent?.neutral ?? 0, negative: sent?.negative ?? 0, mixed: sent?.mixed ?? 0,
    },
    alerts: { open: alertRow?.open ?? 0, critical: alertRow?.critical ?? 0, recent: alertRows },
    capture: {
      feeds_enabled: feedRow?.enabled ?? 0, feeds_failing: feedRow?.failing ?? 0, feeds_stale: feedRow?.stale ?? 0,
      last_run_finished_at: lastRun?.finished_at ?? null, last_run_items_new: lastRun?.items_new ?? 0,
    },
  };
}

briefing.get('/', async (c) => {
  return c.json(await computeBriefing(c.env.DB, c.get('wsId'), new Date()));
});
