// Sends one short Chat Completions request to the Freebuff Developer API using Veer/.env.
// Run: node scripts/freebuff-test.mjs
import { readFileSync } from 'node:fs';
import OpenAI from 'openai';

const envFile = new URL('../.env', import.meta.url);
const env = {};
for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}

const apiKey = env.FREEBUFF_API_KEY;
const baseURL = env.FREEBUFF_BASE_URL;
if (!apiKey) {
  console.error('FREEBUFF_API_KEY is empty in .env');
  process.exit(1);
}

const client = new OpenAI({ apiKey, baseURL, maxRetries: 0 });
try {
  const res = await client.chat.completions.create({
    model: 'deepseek-v4.1-flash',
    messages: [
      { role: 'system', content: 'Reply in one short sentence.' },
      { role: 'user', content: 'Say hello from Veer in Bahasa Malaysia.' },
    ],
  });
  console.log(res.choices[0]?.message?.content ?? '(empty reply)');
} catch (e) {
  if (e?.status === 401) console.error('401: bad API key');
  else if (e?.status === 402) console.error('402: out of credits');
  else if (e?.status === 429) console.error('429: rate limited, wait Retry-After');
  else console.error(e?.status ? `${e.status}: ${e.message}` : e);
  process.exit(1);
}
