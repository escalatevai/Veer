import {
  canonicalUrl,
  detectLanguage,
  findGroup,
  type GroupCandidate,
  type Lang,
  stripHtml,
  titleTokens,
  toSearchText,
} from '../shared/text';
import { audit, jparse, nowIso, SYSTEM, uid } from './db';
import { evaluateAlerts } from './alerts';
import { fetchFeed, fetchSourceItems, type CaptureType, type FeedItem } from './sources';
import type { Publish } from './realtime';
import type { NotifyAlert } from './notify';

export { parseFeed, fetchFeed } from './sources';
export type { FeedItem } from './sources';

export type OutletKind = 'online' | 'print' | 'broadcast' | 'blog' | 'social' | 'wire';
export type Origin = 'feed' | 'manual' | 'import' | 'demo' | 'scraping';
// Wider bucket for where the coverage came from. kind is the channel; source_type names the source family.
export type SourceType = 'news' | 'social' | 'chat' | 'forum' | 'darkweb';
export const SOURCE_TYPES: SourceType[] = ['news', 'social', 'chat', 'forum', 'darkweb'];

export function sourceTypeForKind(kind: OutletKind): SourceType {
  if (kind === 'social') return 'social';
  if (kind === 'blog') return 'forum';
  return 'news';
}

export interface ArticleInput {
  outletId?: string | null;
  outletName: string;
  kind: OutletKind;
  origin: Origin;
  url?: string | null;
  title: string;
  snippet?: string | null;
  publishedAt?: string | null;
  language?: Lang | null;
  languageHint?: Lang[];   // outlet's declared languages; used only when detection is inconclusive
  sourceType?: SourceType;
  author?: string | null;
  scrape_meta?: string | null;
}

export interface InsertResult {
  status: 'inserted' | 'duplicate' | 'rejected';
  id?: string;
  groupId?: string;
  reason?: string;
}

const SNIPPET_MAX = 500; // excerpt only: we link to the publisher rather than republish their text

export async function loadCandidates(db: D1Database, wsId: string, days = 7): Promise<GroupCandidate[]> {
  const since = new Date(Date.now() - days * 86400_000).toISOString();
  const { results } = await db
    .prepare(
      `SELECT group_id, title, canonical_url FROM articles
       WHERE workspace_id = ? AND ts >= ? ORDER BY ts DESC LIMIT 3000`,
    )
    .bind(wsId, since)
    .all<{ group_id: string; title: string; canonical_url: string | null }>();
  return results.map((r) => ({ groupId: r.group_id, tokens: titleTokens(r.title), canonical: r.canonical_url }));
}

function validDate(s: string | null | undefined, fetchedAt: string): string | null {
  if (!s) return null;
  const t = Date.parse(s);
  if (Number.isNaN(t)) return null;
  // Reject dates far in the future (bad feeds); a few hours of skew is tolerated and clamped.
  if (t > Date.parse(fetchedAt) + 36 * 3600_000) return null;
  return new Date(Math.min(t, Date.parse(fetchedAt))).toISOString();
}

/** The one insert path for every kind of coverage. Handles dedupe, language and search text. */
export async function insertArticle(
  db: D1Database,
  wsId: string,
  a: ArticleInput,
  candidates: GroupCandidate[],
): Promise<InsertResult> {
  const title = stripHtml(a.title).slice(0, 400);
  if (title.length < 3) return { status: 'rejected', reason: 'empty title' };
  const fetchedAt = nowIso();
  const canonical = a.url ? canonicalUrl(a.url) : null;
  if (a.url && !canonical) return { status: 'rejected', reason: 'invalid url' };

  if (canonical) {
    const dup = await db
      .prepare('SELECT id FROM articles WHERE workspace_id = ? AND canonical_url = ?')
      .bind(wsId, canonical)
      .first<{ id: string }>();
    if (dup) return { status: 'duplicate', id: dup.id };
  }

  const snippet = a.snippet ? stripHtml(a.snippet).slice(0, SNIPPET_MAX) : null;
  // The headline is the strongest signal. The snippet is consulted only if the headline alone is inconclusive,
  // so a boilerplate or bilingual snippet cannot override a clearly Malay/English/Chinese headline.
  let det = a.language ? { lang: a.language, confidence: 1 } : detectLanguage(title);
  if (!a.language && det.confidence < 0.5 && snippet) det = detectLanguage(`${title}. ${snippet}`);
  if (!a.language && (det.lang === 'unknown' || det.confidence < 0.4)) det = detectLanguage(`${title}. ${snippet ?? ''}`, a.languageHint);
  const publishedAt = validDate(a.publishedAt, fetchedAt);
  const id = uid();
  const groupId = findGroup(title, canonical, candidates) ?? id;

  const sourceType = a.sourceType ?? sourceTypeForKind(a.kind);
  const author = a.author ? stripHtml(a.author).slice(0, 150) : null;
  await db
    .prepare(
      `INSERT INTO articles (id, workspace_id, outlet_id, outlet_name, kind, origin, url, canonical_url, title, snippet,
         language, language_confidence, published_at, fetched_at, ts, group_id, search_text, source_type, author, scrape_meta)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .bind(
      id, wsId, a.outletId ?? null, a.outletName, a.kind, a.origin, a.url ?? null, canonical, title, snippet,
      det.lang, det.confidence, publishedAt, fetchedAt, publishedAt ?? fetchedAt, groupId,
      toSearchText(`${title} ${snippet ?? ''}`), sourceType, author, a.scrape_meta ?? null,
    )
    .run();
  candidates.push({ groupId, tokens: titleTokens(title), canonical });
  return { status: 'inserted', id, groupId };
}

// ───────────── Runner ─────────────

interface OutletRow {
  id: string;
  workspace_id: string;
  name: string;
  kind: OutletKind;
  feed_url: string;
  capture_type: string;
  languages: string;
  feed_consecutive_failures: number;
}

export interface RunSummary {
  workspaces: number;
  feedsAttempted: number;
  feedsFailed: number;
  itemsSeen: number;
  itemsNew: number;
}

export async function runIngest(
  db: D1Database,
  opts: {
    workspaceId?: string; trigger: 'cron' | 'manual'; maxFeeds?: number; fetcher?: typeof fetchFeed;
    hooks?: { publish?: Publish; enrich?: (wsId: string) => Promise<unknown>; safety?: (wsId: string) => Promise<unknown>; notify?: NotifyAlert };
  } = {
    trigger: 'cron',
  },
): Promise<RunSummary> {
  const fetcher = opts.fetcher ?? fetchFeed;
  const max = opts.maxFeeds ?? 30;
  const wsRows = opts.workspaceId
    ? [{ id: opts.workspaceId }]
    : (await db.prepare('SELECT id FROM workspaces').all<{ id: string }>()).results;
  const total: RunSummary = { workspaces: wsRows.length, feedsAttempted: 0, feedsFailed: 0, itemsSeen: 0, itemsNew: 0 };

  for (const ws of wsRows) {
    const runId = uid();
    const started = nowIso();
    // Feeds that keep failing back off to one attempt per 6h, so a dead feed cannot starve healthy ones.
    const backoff = new Date(Date.now() - 6 * 3600_000).toISOString();
    const { results: outlets } = await db
      .prepare(
        `SELECT id, workspace_id, name, kind, feed_url, capture_type, languages, feed_consecutive_failures FROM outlets
         WHERE workspace_id = ? AND feed_enabled = 1 AND feed_url IS NOT NULL
           AND (feed_consecutive_failures < 5 OR feed_last_attempt_at IS NULL OR feed_last_attempt_at < ?)
         ORDER BY COALESCE(feed_last_attempt_at, '') ASC LIMIT ?`,
      )
      .bind(ws.id, backoff, max)
      .all<OutletRow>();
    if (!outlets.length) {
      // Nothing to fetch, but manual/imported coverage can still trip alert rules.
      await opts.hooks?.safety?.(ws.id).catch(() => undefined);
      await evaluateAlerts(db, ws.id, new Date(), opts.hooks?.publish, opts.hooks?.notify).catch(() => undefined);
      await opts.hooks?.enrich?.(ws.id).catch(() => undefined);
      continue;
    }

    const candidates = await loadCandidates(db, ws.id);
    const run = { attempted: 0, failed: 0, seen: 0, fresh: 0 };
    const newIds: string[] = [];

    // Small concurrency pool: stay inside Workers' subrequest and CPU limits.
    let next = 0;
    const worker = async () => {
      while (next < outlets.length) {
        const o = outlets[next++];
        run.attempted++;
        const attempt = nowIso();
        const captureType: CaptureType = o.capture_type === 'sitemap' || o.capture_type === 'page' ? o.capture_type : 'rss';
        let seen = 0;
        try {
          // The fetcher override exists for tests and applies to RSS feeds only.
          const items = opts.fetcher && captureType === 'rss' ? await opts.fetcher(o.feed_url) : await fetchSourceItems(captureType, o.feed_url);
          let fresh = 0;
          for (const it of items.slice(0, 100)) {
            run.seen++;
            seen++;
            const r = await insertArticle(
              db,
              ws.id,
              {
                outletId: o.id,
                outletName: o.name,
                kind: o.kind,
                origin: 'feed',
                url: it.link,
                title: it.title,
                snippet: it.summary,
                publishedAt: it.published,
                languageHint: jparse<Lang[]>(o.languages, []),
              },
              candidates,
            );
            if (r.status === 'inserted') {
              fresh++;
              newIds.push(r.id!);
            }
          }
          run.fresh += fresh;
          await db.batch([
            db
              .prepare(
                `UPDATE outlets SET feed_last_attempt_at = ?, feed_last_success_at = ?, feed_last_error = NULL,
                   feed_consecutive_failures = 0 WHERE id = ?`,
              )
              .bind(attempt, attempt, o.id),
            db
              .prepare(
                `INSERT INTO source_events (id, workspace_id, outlet_id, outlet_name, event, status, capture_type, url,
                   items_seen, items_new, error, at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
              )
              .bind(uid(), ws.id, o.id, o.name, 'capture', 'ok', captureType, o.feed_url, seen, fresh, null, attempt),
          ]);
        } catch (e) {
          run.failed++;
          const msg = String((e as Error).message).slice(0, 300);
          await db.batch([
            db
              .prepare(
                `UPDATE outlets SET feed_last_attempt_at = ?, feed_last_error = ?,
                   feed_consecutive_failures = feed_consecutive_failures + 1 WHERE id = ?`,
              )
              .bind(attempt, msg, o.id),
            db
              .prepare(
                `INSERT INTO source_events (id, workspace_id, outlet_id, outlet_name, event, status, capture_type, url,
                   items_seen, items_new, error, at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
              )
              .bind(uid(), ws.id, o.id, o.name, 'capture', 'failed', captureType, o.feed_url, 0, 0, msg, attempt),
          ]);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(5, outlets.length) }, worker));

    await db
      .prepare(
        `INSERT INTO ingest_runs (id, workspace_id, started_at, finished_at, feeds_attempted, feeds_failed,
           items_seen, items_new, trigger) VALUES (?,?,?,?,?,?,?,?,?)`,
      )
      .bind(runId, ws.id, started, nowIso(), run.attempted, run.failed, run.seen, run.fresh, opts.trigger)
      .run();
    total.feedsAttempted += run.attempted;
    total.feedsFailed += run.failed;
    total.itemsSeen += run.seen;
    total.itemsNew += run.fresh;

    if (run.fresh > 0) await opts.hooks?.publish?.(ws.id, { type: 'articles.new', count: run.fresh });
    await opts.hooks?.publish?.(ws.id, { type: 'capture.done' });
    try {
      await opts.hooks?.safety?.(ws.id);
      await evaluateAlerts(db, ws.id, new Date(), opts.hooks?.publish, opts.hooks?.notify);
      await opts.hooks?.enrich?.(ws.id);
    } catch (e) {
      await audit(db, ws.id, SYSTEM, 'alerts.or_ai_failed', null, null, { error: String((e as Error).message) });
    }
  }
  return total;
}
