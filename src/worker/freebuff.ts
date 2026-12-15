import OpenAI from 'openai';

/** Freebuff Developer API: OpenAI-compatible Chat Completions only (no images, audio, embeddings or Responses API). */
export const FREEBUFF_MODEL = 'deepseek-v4.1-flash';

export interface FreebuffConfig {
  apiKey: string;
  baseUrl: string;
  model?: string;
}

/** Server-side client. Reads only the Freebuff key and base URL, never OPENAI_API_KEY. */
export function freebuffClient({ apiKey, baseUrl }: FreebuffConfig): OpenAI {
  if (!apiKey) throw new Error('FREEBUFF_API_KEY is not set');
  if (!baseUrl) throw new Error('FREEBUFF_BASE_URL is not set');
  return new OpenAI({ apiKey, baseURL: baseUrl });
}

export interface FreebuffChatOptions extends FreebuffConfig {
  system?: string;
  /** Supported Chat Completions fields only; unknown fields are rejected by the API with 400. */
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  stop?: string | string[];
  frequencyPenalty?: number;
  presencePenalty?: number;
  seed?: number;
}

/** One text-only chat completion. Returns the assistant message text. */
export async function freebuffChat(prompt: string, opts: FreebuffChatOptions): Promise<string> {
  const client = freebuffClient(opts);
  const res = await client.chat.completions.create({
    model: opts.model ?? FREEBUFF_MODEL,
    messages: [
      ...(opts.system ? [{ role: 'system' as const, content: opts.system }] : []),
      { role: 'user' as const, content: prompt },
    ],
    ...(opts.temperature !== undefined ? { temperature: opts.temperature } : {}),
    ...(opts.topP !== undefined ? { top_p: opts.topP } : {}),
    ...(opts.maxTokens !== undefined ? { max_tokens: opts.maxTokens } : {}),
    ...(opts.stop !== undefined ? { stop: opts.stop } : {}),
    ...(opts.frequencyPenalty !== undefined ? { frequency_penalty: opts.frequencyPenalty } : {}),
    ...(opts.presencePenalty !== undefined ? { presence_penalty: opts.presencePenalty } : {}),
    ...(opts.seed !== undefined ? { seed: opts.seed } : {}),
  });
  return res.choices[0]?.message?.content ?? '';
}
