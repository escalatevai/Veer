import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { requireAuth } from '../auth';
import { computeCoverage } from '../analytics';
import { filterFromParams, type EntityRow } from '../search';
import { parseQuery } from '../../shared/text';

/** Live intelligence view over captured coverage. Same evidence classes as reports: measured, analyst-tagged, estimated. */
export const insights = new Hono<AppEnv>();
insights.use('*', requireAuth);

insights.get('/', async (c) => {
  const p = new URL(c.req.url).searchParams;
  const f = filterFromParams(p);
  const entityIds = (p.get('entities') ?? '').split(',').filter(Boolean).slice(0, 12);
  let entities: EntityRow[] = [];
  if (entityIds.length) {
    const { results } = await c.env.DB
      .prepare(`SELECT id,name,type,aliases,excludes FROM entities WHERE workspace_id = ? AND id IN (${entityIds.map(() => '?').join(',')})`)
      .bind(c.get('wsId'), ...entityIds)
      .all<EntityRow>();
    entities = results;
  }
  const cov = await computeCoverage(c.env.DB, c.get('wsId'), f, entities);
  const warnings = f.q ? parseQuery(f.q).warnings : [];
  return c.json({ ...cov, warnings });
});
