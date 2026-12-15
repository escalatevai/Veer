import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { AppEnv } from '../env';
import { requireAuth } from '../auth';
import { freebuffChat, FREEBUFF_MODEL } from '../freebuff';

/** Server-side proxy for the Freebuff Developer API. The key never leaves the Worker. */
export const freebuff = new Hono<AppEnv>();
freebuff.use('*', requireAuth);

freebuff.post('/chat', async (c) => {
  const apiKey = c.env.FREEBUFF_API_KEY;
  const baseUrl = c.env.FREEBUFF_BASE_URL;
  if (!apiKey || !baseUrl) {
    throw new HTTPException(503, { message: 'The Freebuff API is not configured (FREEBUFF_API_KEY / FREEBUFF_BASE_URL)' });
  }

  let payload: { prompt?: unknown; system?: unknown; model?: unknown; temperature?: unknown; max_tokens?: unknown };
  try {
    payload = await c.req.json();
  } catch {
    throw new HTTPException(400, { message: 'Invalid JSON' });
  }
  const prompt = typeof payload.prompt === 'string' ? payload.prompt.trim() : '';
  if (!prompt) throw new HTTPException(400, { message: 'prompt is required' });
  const system = typeof payload.system === 'string' ? payload.system : undefined;
  const model = typeof payload.model === 'string' ? payload.model : undefined;
  const temperature = typeof payload.temperature === 'number' ? payload.temperature : undefined;
  const maxTokens = typeof payload.max_tokens === 'number' ? payload.max_tokens : undefined;

  try {
    const reply = await freebuffChat(prompt, { apiKey, baseUrl, system, model, temperature, maxTokens });
    return c.json({ model: model ?? FREEBUFF_MODEL, reply });
  } catch (e) {
    const err = e as { status?: number; message?: string; headers?: Headers };
    const upstream = typeof err.status === 'number' ? err.status : 502;
    const status = upstream === 400 || upstream === 401 || upstream === 402 || upstream === 429 ? upstream : 502;
    if (status === 429) {
      const retryAfter = err.headers?.get?.('retry-after');
      if (retryAfter) c.header('retry-after', retryAfter);
    }
    console.error('freebuff request failed', upstream, err.message);
    return c.json({ error: err.message ?? 'Freebuff request failed' }, status);
  }
});
