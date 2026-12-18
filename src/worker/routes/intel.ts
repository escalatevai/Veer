import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { requireAuth } from '../auth';
import { computeEmerging } from '../intel';

export const intel = new Hono<AppEnv>();
intel.use('*', requireAuth);

// Emerging stories: auto-ranked by momentum, spread and analyst-tagged risk. No rule setup needed.
intel.get('/', async (c) => {
  const limit = Math.min(50, Math.max(1, Number(c.req.query('limit') ?? 20) || 20));
  return c.json(await computeEmerging(c.env.DB, c.get('wsId'), new Date(), limit));
});
