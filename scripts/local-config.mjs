// Writes wrangler.local.jsonc = wrangler.jsonc minus the remote-only `ai` binding, so `wrangler dev`
// runs fully offline (D1 + Durable Objects local). Without the binding the AI endpoints answer 503.
// Freebuff values from .env (if present) are copied into local vars so `npm run dev` can use them.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const src = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8')
  .split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
const cfg = JSON.parse(src);
delete cfg.ai;

const envFile = new URL('../.env', import.meta.url);
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*(FREEBUFF_API_KEY|FREEBUFF_BASE_URL)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const value = m[2].replace(/^["']|["']$/g, '').trim();
    if (value) cfg.vars[m[1]] = value;
  }
}

writeFileSync(new URL('../wrangler.local.jsonc', import.meta.url), JSON.stringify(cfg, null, 2));
