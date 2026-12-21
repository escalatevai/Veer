import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { requireAuth, requireRole } from '../auth';
import { audit, nowIso, uid } from '../db';
import { body } from '../util';
import { isSafeFeedUrl } from '../net';
import { fetchText } from '../sources';
import { detectSocialPlatform, detectChatPlatform, previewFromHtml, extractDescription, SocialPreview } from '../social';

import { safetyHook } from '../hooks';
import { insertArticle } from '../ingest';
import { loadCandidates } from '../ingest';

// Remote scraper Worker service (optional). When wired via wrangler [[services]] and the SCRAPER_KEY secret,
// POST /api/articles/scrape calls the remote scraper first and reuses its extracted metadata instead of the local
// fetch+meta path. When the service is not wired, the existing local path runs.
const SCRAPER_PATH = '/scrape';

interface ScraperResult {
  url: string;
  title: string | null;
  author: string | null;
  published: string | null;
  canonical: string | null;
  siteName: string | null;
  text: string | null;
  wordCount: number | null;
  readingTimeMinutes: number | null;
  method: 'service';
}

async function scrapeViaService(env: AppEnv['Bindings'], url: string, timeoutMs: number): Promise<ScraperResult | null> {
  const scraper = env.SCRAPER;
  const key = env.SCRAPER_KEY;
  if (!scraper || !key) return null;

  // Normalize the binding to a fetchable object. [[services]] can expose a plain Fetcher or an object with a fetch() method.
  const fetcher = typeof (scraper as any)?.fetch === 'function' ? (scraper as any).fetch.bind(scraper) : (scraper as any);
  const path = env.SCRAPER_URL ?? SCRAPER_PATH;

  let res: Response;
  try {
    res = await fetcher(`https://scraper${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-scraper-key': key },
      body: JSON.stringify({ url, maxChars: 20000 }), // keep the cap low; the route stores only metadata + a short excerpt
    });
  } catch (e) {
    return null;
  }

  if (!res.ok) return null;

  let data: any;
  try { data = await res.json(); } catch { return null; }

  if (!data || typeof data.url !== 'string') return null;

  return {
    url,
    title: data.title ?? null,
    author: data.author ?? null,
    published: data.published ?? null,
    canonical: data.canonical ?? null,
    siteName: data.siteName ?? null,
    text: data.text ?? null,
    wordCount: data.wordCount ?? null,
    readingTimeMinutes: data.readingTimeMinutes ?? null,
    method: 'service',
  };
}

function extractFromScraperResult(r: ScraperResult): { extracted: Pick<SocialPreview, 'title' | 'snippet' | 'author' | 'published'>; scrape_meta: string } {
  // Source of truth from the remote scraper when available; fall back to derived values only when a field is truly missing.
  const title = r.title ?? r.siteName ?? '';
  const author = r.author ?? null;
  const published = r.published ?? null;
  // If the scraper returned a full body, store a short excerpt only — do not republish the whole article.
  const snippet = (() => {
    if (!r.text) return null;
    const desc = extractDescription(`<meta name="description" content="${r.text.slice(0, 3000)}">`, 2000);
    return desc ?? r.text.slice(0, 500) ?? null;
  })();
  const scrape_meta = JSON.stringify({ method: r.method, status: 'ok', fetchedAt: nowIso(), wordCount: r.wordCount, readingTimeMinutes: r.readingTimeMinutes });
  return { extracted: { title, snippet: snippet, author, published }, scrape_meta };
}

const app = new Hono<AppEnv>();

// Apply auth middleware so that c.get('user') and c.get('wsId') are set
app.use('*', requireAuth);

app.post('/', requireRole('analyst'), async (c) => {
  const b = await body(c, z.object({ url: z.string().trim().min(8).max(1000) }));
  const url = b.url;

  // 1. URL validation: must be public https, safe, not private
  if (!isSafeFeedUrl(url)) {
    throw new HTTPException(400, { message: 'Enter a public https URL.' });
  }

  // 2. Try the remote scraper service first when it is wired; it returns extracted metadata without republishing the body.
  const service = await scrapeViaService(c.env, url, 12000);
  let extracted: Partial<SocialPreview>;
  let scrape_meta: string;
  let html: string | undefined;
  let sourceType: 'news' | 'social' | 'chat' = 'news';

  if (service && service.title) {
    // Use the remote extraction as the source of truth for title/author/published.
    const { extracted: svc, scrape_meta: svcMeta } = extractFromScraperResult(service);
    extracted = svc;
    scrape_meta = svcMeta;
    sourceType = 'news';
  } else {
    // Fall back to the local Workers fetch when the service is not wired, not healthy, or returned no title.
    html = undefined;
    try {
      html = await fetchText(url, { timeoutMs: 10000, accept: 'text/html, application/xhtml+xml;q=0.9, */*;q=0.5' });
    } catch (e) {
      throw new HTTPException(422, { message: `Could not fetch this URL: ${String((e as Error).message).slice(0, 200)}` });
    }

    // 3. Detect platform and extract meta (title, author, published date)
    // Try social/chat platforms first; fall back to generic title/hostname
    extracted = {};
    const social = detectSocialPlatform(url) ?? detectChatPlatform(url);
    if (social) {
      try {
        const p: SocialPreview = await previewFromHtml(html, social, `${social.label} post`);
        extracted = { title: p.title, snippet: p.snippet, author: p.author, published: p.published };
        sourceType = 'social';
      } catch (e) {
        // If platform extraction fails, fall back to generic title below
      }
    } else {
      // Non-social page: extract snippet from og:description or meta description
      const ogDesc = extractDescription(html ?? '', 2000);
      if (ogDesc) (extracted.snippet as string | undefined | null) = ogDesc;
      sourceType = 'news';
    }

    scrape_meta = JSON.stringify({
      method: 'direct',
      status: 'ok',
      fetchedAt: nowIso(),
    });
  }

  // 4. Clean failure: no fabricated title/author/date/excerpt
  // If we still have no title from metadata, derive one from the <title> tag or hostname (not invented).
  // This path is reachable only for the local fetch branch when html is present; the service branch already has a title or nothing.
  const htmlForTitle = html ?? (service?.text ?? '');
  const title = extracted.title ?? (htmlForTitle.includes('<html') || htmlForTitle.includes('<!DOCTYPE')
    ? (() => {
        const m = htmlForTitle.match(/<title>([\s\S]*?)<\/title>/i);
        return m ? m[1] : new URL(url).hostname;
      })()
    : new URL(url).hostname);

  // 5. Resolve outlet (use null id and default name for now)
  const outletName = 'Scraped';
  const outletId: string | null = null;

  // 6. Insert article with origin 'scraping' and scrape_meta
  const r = await insertArticle(c.env.DB, c.get('wsId'), {
    outletId: outletId,
    outletName,
    kind: 'social', // generic kind; refine later if sourceType warrants a different outlet kind
    origin: 'scraping' as const,
    url,
    title,
    snippet: extracted.snippet ?? null,
    publishedAt: extracted.published ?? null,
    language: null,
    languageHint: [],
    sourceType: sourceType,
    author: extracted.author ?? null,
    scrape_meta,
  }, await loadCandidates(c.env.DB, c.get('wsId')));

  if (r.status === 'rejected') throw new HTTPException(400, { message: r.reason ?? 'rejected' });
  if (r.status === 'inserted') {
    await audit(c.env.DB, c.get('wsId'), { id: c.get('user').id, name: c.get('user').name }, 'article.scraped', 'article', r.id!, { url, scrape_meta: JSON.parse(scrape_meta) });
    await safetyHook(c.env)(c.get('wsId'));
  }
  return c.json({ ...r, scrape_meta: JSON.parse(scrape_meta) }, r.status === 'inserted' ? 201 : 200);
});

export default app;
