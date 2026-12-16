import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { requireAuth, requireRole } from '../auth';
import { audit, auditStmt, nowIso, uid } from '../db';
import { body, notFound } from '../util';
import { computeCoverage } from '../analytics';
import { parseQuery } from '../../shared/text';

/**
 * AMEC Integrated Evaluation Framework evaluations.
 * Outputs come from captured coverage and stay measured. Outtakes, outcomes and impact
 * are entered by the team with their source, because Veer holds no survey or sales data.
 */
export const amec = new Hono<AppEnv>();
amec.use('*', requireAuth);

const actor = (c: { get: (k: 'user') => { id: string; name: string } }) => ({ id: c.get('user').id, name: c.get('user').name });
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const evalBody = z.object({
  title: z.string().trim().min(1).max(200),
  campaign_id: z.string().nullable().optional(),
  date_from: z.string().regex(DATE, 'Use YYYY-MM-DD'),
  date_to: z.string().regex(DATE, 'Use YYYY-MM-DD'),
  query: z.string().trim().max(500).nullable().optional(),
  objective: z.string().trim().max(4000).default(''),
  audiences: z.string().trim().max(4000).default(''),
  activities: z.string().trim().max(4000).default(''),
  outtakes: z.string().trim().max(4000).default(''),
  outcomes: z.string().trim().max(4000).default(''),
  impact: z.string().trim().max(4000).default(''),
  method: z.string().trim().max(4000).default(''),
});

amec.get('/', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT a.id, a.title, a.date_from, a.date_to, a.campaign_id, a.created_at, a.updated_at,
            k.name AS campaign_name, u.name AS created_by_name
     FROM amec_evaluations a LEFT JOIN campaigns k ON k.id = a.campaign_id JOIN users u ON u.id = a.created_by
     WHERE a.workspace_id = ? ORDER BY a.updated_at DESC LIMIT 200`,
  ).bind(c.get('wsId')).all();
  return c.json({ evaluations: results });
});

/** Load one evaluation with live measured outputs. Shared by the AMEC page and report snapshots. */
export async function loadAmecReview(db: D1Database, wsId: string, id: string) {
  const row = await db.prepare(
    `SELECT a.*, k.name AS campaign_name, u.name AS created_by_name
     FROM amec_evaluations a LEFT JOIN campaigns k ON k.id = a.campaign_id JOIN users u ON u.id = a.created_by
     WHERE a.id = ? AND a.workspace_id = ?`,
  ).bind(id, wsId).first<Record<string, unknown>>();
  if (!row) return null;
  const outputs = await computeCoverage(db, wsId, {
    campaignId: (row.campaign_id as string | null) ?? undefined,
    q: (row.query as string | null) || undefined,
    from: new Date(`${row.date_from}T00:00:00+08:00`).toISOString(),
    to: new Date(`${row.date_to}T23:59:59.999+08:00`).toISOString(),
  });
  return { evaluation: row, outputs, warnings: row.query ? parseQuery(row.query as string).warnings : [] };
}

amec.get('/:id', async (c) => {
  const data = await loadAmecReview(c.env.DB, c.get('wsId'), c.req.param('id'));
  if (!data) notFound();
  return c.json(data);
});

amec.post('/', requireRole('analyst'), async (c) => {
  const b = await body(c, evalBody);
  if (b.date_to < b.date_from) throw new HTTPException(400, { message: 'End date is before start date' });
  if (b.campaign_id && !(await c.env.DB.prepare('SELECT 1 AS x FROM campaigns WHERE id=? AND workspace_id=?').bind(b.campaign_id, c.get('wsId')).first())) {
    throw new HTTPException(400, { message: 'Unknown campaign' });
  }
  const id = uid();
  const now = nowIso();
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO amec_evaluations (id,workspace_id,campaign_id,title,objective,audiences,activities,outtakes,outcomes,impact,method,date_from,date_to,query,created_by,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).bind(id, c.get('wsId'), b.campaign_id ?? null, b.title, b.objective, b.audiences, b.activities, b.outtakes, b.outcomes, b.impact, b.method, b.date_from, b.date_to, b.query || null, c.get('user').id, now, now),
    auditStmt(c.env.DB, c.get('wsId'), actor(c), 'amec.created', 'amec', id, { title: b.title }),
  ]);
  return c.json({ id }, 201);
});

amec.put('/:id', requireRole('analyst'), async (c) => {
  const b = await body(c, evalBody);
  if (b.date_to < b.date_from) throw new HTTPException(400, { message: 'End date is before start date' });
  if (b.campaign_id && !(await c.env.DB.prepare('SELECT 1 AS x FROM campaigns WHERE id=? AND workspace_id=?').bind(b.campaign_id, c.get('wsId')).first())) {
    throw new HTTPException(400, { message: 'Unknown campaign' });
  }
  const r = await c.env.DB.prepare(
    `UPDATE amec_evaluations SET campaign_id=?, title=?, objective=?, audiences=?, activities=?, outtakes=?, outcomes=?, impact=?, method=?, date_from=?, date_to=?, query=?, updated_at=?
     WHERE id=? AND workspace_id=?`,
  ).bind(b.campaign_id ?? null, b.title, b.objective, b.audiences, b.activities, b.outtakes, b.outcomes, b.impact, b.method, b.date_from, b.date_to, b.query || null, nowIso(), c.req.param('id'), c.get('wsId')).run();
  if (!r.meta.changes) notFound();
  await audit(c.env.DB, c.get('wsId'), actor(c), 'amec.updated', 'amec', c.req.param('id'), { title: b.title });
  return c.json({ ok: true });
});

amec.delete('/:id', requireRole('manager'), async (c) => {
  const r = await c.env.DB.prepare('DELETE FROM amec_evaluations WHERE id=? AND workspace_id=?').bind(c.req.param('id'), c.get('wsId')).run();
  if (!r.meta.changes) notFound();
  await audit(c.env.DB, c.get('wsId'), actor(c), 'amec.deleted', 'amec', c.req.param('id'));
  return c.json({ ok: true });
});
