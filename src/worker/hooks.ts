import { aiConfig, enrich } from './ai';
import type { Env } from './env';
import { makePublish } from './realtime';
import { notifyAlert, type NotifyAlert } from './notify';

/** Post-ingest AI enrichment; a no-op unless the workspace opted in and a provider exists. */
export const enrichHook = (env: Env) => async (wsId: string) => {
  if (!env.AI) return;
  const r = await enrich(env.DB, env.AI, aiConfig(env), wsId, { limit: 25 });
  if (r.processed) await makePublish(env)(wsId, { type: 'ai.done', processed: r.processed });
};

/** Delivers new alerts to each member who chose email or Telegram. */
export const notifyHook = (env: Env): NotifyAlert => async (wsId, alert) => {
  await notifyAlert(env, env.DB, wsId, alert);
};
