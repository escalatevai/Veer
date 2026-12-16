import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { requireAuth } from '../auth';
import { computeCoverage } from '../analytics';
import { filterFromParams, type EntityRow } from '../search';
import { parseQuery } from '../../shared/text';
import { aiConfig, budget, logUsage, modelFor, narrateInsights } from '../ai';
import { audit } from '../db';
import { body } from '../util';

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

/** AI narrative over the current scope. Uses the 'insights' model; suggestion only. */
insights.post('/narrate', async (c) => {
  const b = await body(c, z.object({
    from: z.string().max(60), to: z.string().max(60),
    campaign: z.string().max(100).optional(), q: z.string().max(500).optional(),
    entities: z.array(z.string().max(100)).max(12).optional(),
  }));
  const wsId = c.get('wsId');
  const cfg = aiConfig(c.env);
  if (!c.env.AI) {
    throw new HTTPException(503, { message: 'The Workers AI binding is not available on this deployment. Deploy on Cloudflare with the AI binding enabled.' });
  }
  const bud = await budget(c.env.DB, wsId);
  if (!bud.enabled) throw new HTTPException(409, { message: 'AI is not enabled for this workspace' });
  if (bud.remaining < 3) throw new HTTPException(409, { message: 'Daily AI budget used up' });

  const p = new URLSearchParams();
  if (b.from) p.set('from', b.from);
  if (b.to) p.set('to', b.to);
  if (b.campaign) p.set('campaign', b.campaign);
  if (b.q) p.set('q', b.q);
  const f = filterFromParams(p);
  const entityIds = (b.entities ?? []).filter(Boolean).slice(0, 12);
  let entities: EntityRow[] = [];
  if (entityIds.length) {
    const { results } = await c.env.DB
      .prepare(`SELECT id,name,type,aliases,excludes FROM entities WHERE workspace_id = ? AND id IN (${entityIds.map(() => '?').join(',')})`)
      .bind(wsId, ...entityIds)
      .all<EntityRow>();
    entities = results;
  }
  const cov = await computeCoverage(c.env.DB, wsId, f, entities);
  const m = cov.measured;
  if (!m.articles) throw new HTTPException(409, { message: 'No coverage in this scope to narrate' });
  const facts = {
    period: { from: f.from ?? null, to: f.to ?? null, query: f.q ?? null },
    stories: m.stories, articles: m.articles, outlets: m.outlets,
    by_language: m.by_language, by_channel: m.by_kind, timeline: m.timeline,
    top_outlets: m.top_outlets.slice(0, 5),
    most_carried_stories: m.top_stories.slice(0, 6).map((s) => ({ headline: s.title, outlets: s.outlets, articles: s.articles })),
    share_of_voice: cov.share_of_voice?.entities ?? null,
    analyst_tagged: { tagged: cov.analyst_tagged.tagged, of: m.articles, positive: cov.analyst_tagged.positive, neutral: cov.analyst_tagged.neutral, negative: cov.analyst_tagged.negative, mixed: cov.analyst_tagged.mixed },
  };
  const model = modelFor(cfg, 'insights');
  try {
    const text = await narrateInsights(c.env.AI, cfg, facts);
    await logUsage(c.env.DB, wsId, c.get('user').id, 'insights', model, 3, true);
    await audit(c.env.DB, wsId, { id: c.get('user').id, name: c.get('user').name }, 'ai.insights_narrated', null, null, { model });
    return c.json({ text, model, note: 'AI-written narrative from the measured figures above. Check every number before you use it.' });
  } catch (e) {
    if (e instanceof HTTPException) throw e;
    await logUsage(c.env.DB, wsId, c.get('user').id, 'insights', model, 3, false, (e as Error).message);
    throw new HTTPException(502, { message: `The AI model call failed: ${(e as Error).message}` });
  }
});
