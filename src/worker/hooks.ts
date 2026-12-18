import { aiConfig, enrich } from './ai';
import type { Env } from './env';
import { makePublish } from './realtime';
import { notifyAlert, type NotifyAlert } from './notify';
import { scanChildSafety } from './safety';

/** Child safety screen: flags possible child exploitation items, clears their excerpt, and raises a critical alert. */
export const safetyHook = (env: Env) => async (wsId: string) => {
  const notify: NotifyAlert = async (ws, alert) => { await notifyAlert(env, env.DB, ws, alert); };
  return scanChildSafety(env.DB, env.AI, aiConfig(env), wsId, { limit: 40, publish: makePublish(env), notify }).catch((e) => {
    console.warn('safety scan failed', String((e as Error).message));
    return { scanned: 0, flagged: 0, alerts: 0, ai_used: false, deferred: 0, gave_up: 0, errors: [String((e as Error).message)] };
  });
};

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
