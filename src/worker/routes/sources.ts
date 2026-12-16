import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { requireAuth, requireRole } from '../auth';
import { audit, auditStmt, nowIso, uid } from '../db';
import { body, notFound } from '../util';
import { isSafeFeedUrl } from '../net';
import { STARTER_OUTLETS } from '../seed';
import {
  CAPTURE_TYPES,
  discoverSources,
  hostOf,
  normalizeSourceUrl,
  readSource,
  sourceHealth,
  suggestNameFromUrl,
  type CaptureType,
} from '../sources';

/**
 * Live coverage setup. One step adds an outlet source (RSS feed, sitemap or public page):
 * Veer reads it first, then saves it and turns on capture. Nothing is enabled unless it can be read.
 */
export const sources = new Hono<AppEnv>();
sources.use('*', requireAuth);

const actor = (c: { get: (k: 'user') => { id: string; name: string } }) => ({ id: c.get('user').id, name: c.get('user').name });
const KINDS = ['online', 'print', 'broadcast', 'blog', 'social', 'wire'] as const;
const LANGS = ['ms', 'en', 'zh', 'ta'] as const;

// ───────────── Catalog of Malaysian outlets (starter list, sites only) ─────────────

sources.get('/catalog', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT id, name, website, feed_url, capture_type, feed_enabled FROM outlets WHERE workspace_id = ?',
  ).bind(c.get('wsId')).all<{ id: string; name: string; website: string | null; feed_url: string | null; capture_type: string; feed_enabled: number }>();
  const byName = new Map(results.map((o) => [o.name.toLowerCase(), o]));
  const byHost = new Map(results.filter((o) => o.website).map((o) => [hostOf(o.website), o]));
  return c.json({
    outlets: STARTER_OUTLETS.map((o) => {
      const m = byName.get(o.name.toLowerCase()) ?? (o.website ? byHost.get(hostOf(o.website)) : undefined);
      return {
        name: o.name,
        kind: o.kind,
        languages: o.languages,
        website: o.website || null,
        outlet_id: m?.id ?? null,
        configured: !!m?.feed_url,
        capture_type: m?.capture_type ?? null,
        live: !!m?.feed_url && !!m?.feed_enabled,
      };
    }),
  });
});

// ───────────── Discovery ─────────────

sources.post('/discover', requireRole('analyst'), async (c) => {
  const b = await body(c, z.object({ url: z.string().trim().min(4).max(500) }));
  const website = normalizeSourceUrl(b.url);
  if (!website) throw new HTTPException(400, { message: 'Enter a public website or feed address (https).' });
  let result;
  try {
    result = await discoverSources(website);
  } catch (e) {
    throw new HTTPException(422, { message: String((e as Error).message || 'Could not read that address').slice(0, 300) });
  }
  const wsId = c.get('wsId');
  const { results } = await c.env.DB.prepare('SELECT id, name, website, kind, languages FROM outlets WHERE workspace_id = ?').bind(wsId).all<{ id: string; name: string; website: string | null; kind: string; languages: string }>();
  const host = hostOf(website);
  const catalog = STARTER_OUTLETS.find((o) => o.website && hostOf(o.website) === host) ?? null;
  const existing = results.find((o) => hostOf(o.website) === host)
    ?? (catalog ? results.find((o) => o.name.toLowerCase() === catalog.name.toLowerCase()) : undefined)
    ?? null;
  return c.json({
    ...result,
    suggested_name: catalog?.name ?? existing?.name ?? result.suggested_name,
    catalog: catalog ? { name: catalog.name, kind: catalog.kind, languages: catalog.languages, website: catalog.website } : null,
    outlet_id: existing?.id ?? null,
    existing_name: existing?.name ?? null,
  });
});

// ───────────── One-step add / configure ─────────────

const addBody = z.object({
  url: z.string().trim().min(4).max(500),
  capture_type: z.enum(['auto', 'rss', 'sitemap', 'page']).default('auto'),
  outlet_id: z.string().nullable().optional(),
  name: z.string().trim().min(1).max(150).optional(),
  website: z.string().trim().max(300).optional(),
  kind: z.enum(KINDS).optional(),
  languages: z.array(z.enum(LANGS)).max(4).optional(),
});

sources.post('/', requireRole('analyst'), async (c) => {
  const b = await body(c, addBody);
  const wsId = c.get('wsId');
  const db = c.env.DB;
  const url = normalizeSourceUrl(b.url);
  if (!url || !isSafeFeedUrl(url)) throw new HTTPException(400, { message: 'Enter a public https address.' });

  // Read the source before saving it, so a broken address is never enabled.
  let capture;
  try {
    capture = await readSource({ url, type: b.capture_type });
  } catch (e) {
    throw new HTTPException(422, { message: `Could not read this source. ${String((e as Error).message)}` });
  }
  const type: CaptureType = CAPTURE_TYPES.includes(capture.type) ? capture.type : 'rss';
  const sample = capture.items.slice(0, 3).map((i) => i.title);
  const now = nowIso();

  // Find the outlet to attach to: explicit id, same website host, or same name.
  const { results: outlets } = await db
    .prepare('SELECT id, name, website, feed_url, feed_enabled FROM outlets WHERE workspace_id = ?')
    .bind(wsId).all<{ id: string; name: string; website: string | null; feed_url: string | null; feed_enabled: number }>();
  let target = b.outlet_id ? outlets.find((o) => o.id === b.outlet_id) ?? null : null;
  if (!target) {
    const host = hostOf(url);
    target = outlets.find((o) => hostOf(o.website) === host)
      ?? (b.name ? outlets.find((o) => o.name.toLowerCase() === b.name!.toLowerCase()) : null)
      ?? null;
  }

  let outletId: string;
  let name: string;
  if (target) {
    outletId = target.id;
    name = target.name;
    const website = !target.website && b.website ? b.website : (b.website ?? null);
    await db.batch([
      db.prepare(
        `UPDATE outlets SET feed_url = ?, capture_type = ?, feed_enabled = 1, feed_consecutive_failures = 0,
           feed_last_error = NULL, feed_last_attempt_at = ?, website = COALESCE(website, ?),
           kind = COALESCE(?, kind), languages = COALESCE(?, languages)
         WHERE id = ? AND workspace_id = ?`,
      ).bind(url, type, now, website, b.kind ?? null, b.languages ? JSON.stringify(b.languages) : null, outletId, wsId),
      auditStmt(db, wsId, actor(c), 'source.configured', 'outlet', outletId, { url, capture_type: type, items: capture.items.length }),
    ]);
  } else {
    name = b.name?.trim() || suggestNameFromUrl(url) || hostOf(url);
    if (!name) throw new HTTPException(400, { message: 'Add an outlet name for this source.' });
    outletId = uid();
    const website = b.website || new URL(url).origin;
    try {
      await db.batch([
        db.prepare(
          `INSERT INTO outlets (id, workspace_id, name, kind, languages, website, feed_url, capture_type, feed_enabled,
             feed_last_attempt_at, info_source, created_at) VALUES (?,?,?,?,?,?,?,?,1,?,?,?)`,
        ).bind(outletId, wsId, name, b.kind ?? 'online', JSON.stringify(b.languages ?? []), website, url, type, now,
          'Added from live source setup (not yet verified)', nowIso()),
        auditStmt(db, wsId, actor(c), 'source.added', 'outlet', outletId, { name, url, capture_type: type, items: capture.items.length }),
      ]);
    } catch (e) {
      if (String(e).includes('UNIQUE')) throw new HTTPException(409, { message: 'An outlet with that name already exists. Pick it in the list instead.' });
      throw e;
    }
  }

  // Record the read that proved the source works. Capture itself runs on the next schedule or manual run.
  await db.prepare(
    `INSERT INTO source_events (id, workspace_id, outlet_id, outlet_name, event, status, capture_type, url, items_seen, items_new, error, at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).bind(uid(), wsId, outletId, name, 'test', 'ok', type, url, capture.items.length, 0, null, now).run();

  return c.json({ id: outletId, name, capture_type: type, url, items_seen: capture.items.length, sample }, 201);
});

// ───────────── Test a configured source now ─────────────

sources.post('/:id/test', requireRole('analyst'), async (c) => {
  const wsId = c.get('wsId');
  const db = c.env.DB;
  const o = await db
    .prepare('SELECT id, name, capture_type, feed_url, feed_enabled, feed_last_error, feed_last_success_at, feed_last_attempt_at, feed_consecutive_failures FROM outlets WHERE id = ? AND workspace_id = ?')
    .bind(c.req.param('id'), wsId)
    .first<{ id: string; name: string; capture_type: string; feed_url: string | null; feed_enabled: number; feed_last_error: string | null; feed_last_success_at: string | null; feed_last_attempt_at: string | null; feed_consecutive_failures: number }>();
  if (!o) notFound();
  if (!o.feed_url) throw new HTTPException(400, { message: 'This outlet has no source yet.' });
  const type: CaptureType = o.capture_type === 'sitemap' || o.capture_type === 'page' ? o.capture_type : 'rss';
  const now = nowIso();
  try {
    const r = await readSource({ url: o.feed_url, type });
    await db.batch([
      db.prepare(
        `UPDATE outlets SET feed_last_attempt_at = ?, feed_last_success_at = COALESCE(feed_last_success_at, ?),
           feed_last_error = NULL, feed_consecutive_failures = 0 WHERE id = ? AND workspace_id = ?`,
      ).bind(now, now, o.id, wsId),
      db.prepare(
        `INSERT INTO source_events (id, workspace_id, outlet_id, outlet_name, event, status, capture_type, url, items_seen, items_new, error, at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      ).bind(uid(), wsId, o.id, o.name, 'test', 'ok', type, o.feed_url, r.items.length, 0, null, now),
      auditStmt(db, wsId, actor(c), 'source.tested', 'outlet', o.id, { ok: true, items: r.items.length }),
    ]);
    const after = await db.prepare('SELECT feed_url, feed_enabled, feed_last_error, feed_last_success_at, feed_last_attempt_at, feed_consecutive_failures FROM outlets WHERE id = ?').bind(o.id).first<any>();
    return c.json({ ok: true, items: r.items.length, sample: r.items.slice(0, 3).map((i) => i.title), health: sourceHealth(after).health });
  } catch (e) {
    const msg = String((e as Error).message).slice(0, 300);
    await db.batch([
      db.prepare(
        `UPDATE outlets SET feed_last_attempt_at = ?, feed_last_error = ?,
           feed_consecutive_failures = feed_consecutive_failures + 1 WHERE id = ? AND workspace_id = ?`,
      ).bind(now, msg, o.id, wsId),
      db.prepare(
        `INSERT INTO source_events (id, workspace_id, outlet_id, outlet_name, event, status, capture_type, url, items_seen, items_new, error, at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      ).bind(uid(), wsId, o.id, o.name, 'test', 'failed', type, o.feed_url, 0, 0, msg, now),
      auditStmt(db, wsId, actor(c), 'source.tested', 'outlet', o.id, { ok: false, error: msg }),
    ]);
    const after = await db.prepare('SELECT feed_url, feed_enabled, feed_last_error, feed_last_success_at, feed_last_attempt_at, feed_consecutive_failures FROM outlets WHERE id = ?').bind(o.id).first<any>();
    return c.json({ ok: false, error: msg, items: 0, health: sourceHealth(after).health });
  }
});
