// Live source capture: RSS/Atom feeds, XML sitemaps and public listing pages.
// Every fetch goes through the same outbound policy as feeds (https, no private hosts).
import { XMLParser } from 'fast-xml-parser';
import { stripHtml } from '../shared/text';
import { isSafeFeedUrl } from './net';

export type CaptureType = 'rss' | 'sitemap' | 'page';
export const CAPTURE_TYPES: CaptureType[] = ['rss', 'sitemap', 'page'];

export interface FeedItem {
  title: string;
  link: string | null;
  published: string | null;
  summary: string | null;
}

const xml = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  trimValues: true,
  processEntities: true,
});

const text = (v: unknown): string => {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return String(v);
  if (typeof v === 'object' && '#text' in (v as object)) return String((v as Record<string, unknown>)['#text']);
  return '';
};
const arr = <T>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

// ───────────── Fetch helpers ─────────────

const MAX_BODY_CHARS = 2_000_000;

export async function fetchText(url: string, opts: { timeoutMs?: number; accept?: string; headers?: Record<string, string> } = {}): Promise<string> {
  if (!isSafeFeedUrl(url)) throw new Error('unsafe or non-https url');
  const res = await fetch(url, {
    headers: {
      'user-agent': 'VeerBot/0.1 (media monitoring; feed and sitemap reader)',
      accept: opts.accept ?? 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8, text/html;q=0.7, */*;q=0.5',
      ...opts.headers,
    },
    signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.text();
  if (body.length > MAX_BODY_CHARS) throw new Error('response too large');
  return body;
}

// ───────────── RSS / Atom ─────────────

export function parseFeed(body: string): FeedItem[] {
  const doc = xml.parse(body);
  const items: FeedItem[] = [];
  const rssItems = arr<Record<string, unknown>>(doc?.rss?.channel?.item ?? doc?.['rdf:RDF']?.item);
  for (const it of rssItems) {
    items.push({
      title: text(it.title),
      link: text(it.link) || text(it.guid) || null,
      published: text(it.pubDate) || text(it['dc:date']) || null,
      summary: text(it.description) || text(it['content:encoded']) || null,
    });
  }
  for (const e of arr<Record<string, unknown>>(doc?.feed?.entry)) {
    const links = arr<Record<string, unknown>>(e.link as never);
    const alt = links.find((l) => !l['@_rel'] || l['@_rel'] === 'alternate') ?? links[0];
    items.push({
      title: text(e.title),
      link: (alt?.['@_href'] as string) ?? null,
      published: text(e.published) || text(e.updated) || null,
      summary: text(e.summary) || text(e.content) || null,
    });
  }
  return items.filter((i) => i.title);
}

export async function fetchFeed(url: string): Promise<FeedItem[]> {
  if (!isSafeFeedUrl(url)) throw new Error('unsafe or non-https feed url');
  const body = await fetchText(url, { accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8' });
  const items = parseFeed(body);
  if (!items.length) throw new Error('no items parsed (not an RSS/Atom feed?)');
  return items;
}

// ───────────── Sitemaps ─────────────

function slugTitle(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    const seg = u.pathname.split('/').filter(Boolean).pop() ?? '';
    let s = decodeURIComponent(seg).replace(/\.(s?html?|php|aspx?|jsp)$/i, '');
    s = s.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (s.length < 12) return '';
    if (/^\d+[\d ]*$/.test(s)) return '';
    return s.charAt(0).toUpperCase() + s.slice(1);
  } catch {
    return '';
  }
}

export function parseSitemap(body: string): { index: string[]; items: FeedItem[] } {
  let doc: any;
  try { doc = xml.parse(body); } catch { return { index: [], items: [] }; }
  const index = arr<any>(doc?.sitemapindex?.sitemap).map((s) => text(s?.loc)).filter(Boolean);
  const items: FeedItem[] = [];
  for (const u of arr<any>(doc?.urlset?.url)) {
    const link = text(u?.loc);
    if (!link) continue;
    const newsTitle = text(u?.['news:title']) || text(u?.title);
    const title = (newsTitle || slugTitle(link)).replace(/\s+/g, ' ').trim();
    if (title.length < 8) continue;
    // Without a declared title, only keep URLs that look like articles (not static pages such as /exchange-rates).
    if (!newsTitle && !slugLooksLikeArticle(link)) continue;
    items.push({
      title,
      link,
      published: text(u?.['news:publication_date']) || text(u?.lastmod) || null,
      summary: null,
    });
  }
  return { index, items };
}

function slugLooksLikeArticle(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    const seg = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() ?? '');
    if (/\d{4}[/-]\d{1,2}/.test(u.pathname)) return true;
    if (/^\d{5,}$/.test(seg)) return true;
    return seg.length >= 20 && seg.includes('-') && /[a-zA-Z\u00C0-\uFFFF]/.test(seg);
  } catch { return false; }
}

const ARTICLE_PATH = /(news|story|stories|article|articles|berita|post|posts|content|world|business|nation|metro|opinion|sport|hiburan|ekonomi|malaysia|dunia)/i;

function finalizeSitemap(items: FeedItem[]): FeedItem[] {
  const now = Date.now();
  const dedup = new Map<string, FeedItem>();
  for (const it of items) {
    if (!it.link || dedup.has(it.link)) continue;
    try {
      const u = new URL(it.link);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') continue;
    } catch { continue; }
    dedup.set(it.link, it);
  }
  const all = [...dedup.values()];
  // Keep recent entries when the sitemap gives dates; otherwise keep article-looking paths first.
  const dated = all.filter((i) => i.published && !Number.isNaN(Date.parse(i.published)));
  const recent = dated.filter((i) => {
    const t = Date.parse(i.published!);
    return t <= now + 36 * 3600_000 && now - t <= 21 * 86400_000;
  });
  const pool = recent.length ? recent : all;
  const scored = pool.map((i) => {
    let score = 0;
    if (ARTICLE_PATH.test(i.link ?? '')) score += 2;
    if (i.summary) score += 1;
    if (i.published) score += 1;
    return { i, score, t: i.published ? Date.parse(i.published) || 0 : 0 };
  });
  scored.sort((a, b) => b.t - a.t || b.score - a.score);
  return scored.slice(0, 80).map((s) => s.i);
}

type TextReader = (url: string) => Promise<string>;

async function sitemapFromText(body: string, read: TextReader): Promise<FeedItem[]> {
  const first = parseSitemap(body);
  if (first.items.length) return finalizeSitemap(first.items);
  if (!first.index.length) return [];
  const kids = first.index
    .filter((u) => isSafeFeedUrl(u))
    .map((u) => ({ u, rank: /(post|news|article|story|berita|daily)/i.test(u) ? 0 : 1 }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 4);
  const parts = await Promise.all(kids.map(async (k) => {
    try { return parseSitemap(await read(k.u)).items; } catch { return []; }
  }));
  return finalizeSitemap(parts.flat());
}

export async function fetchSitemap(url: string, read: TextReader = (u) => fetchText(u, { timeoutMs: 8000 })): Promise<FeedItem[]> {
  if (!isSafeFeedUrl(url)) throw new Error('unsafe or non-https sitemap url');
  const items = await sitemapFromText(await read(url), read);
  if (!items.length) throw new Error('no usable article links found in sitemap');
  return items;
}

// ───────────── Public listing pages ─────────────

const SKIP_SEG = /^(tag|tags|category|categories|author|authors|about|contact|privacy|terms|policy|login|signin|sign-in|register|subscribe|newsletter|search|sitemap|rss|feed|advertise|careers|faq|help|video|videos|photo|photos|gallery|podcast|events|index\.html?)$/i;

export function parsePage(html: string, pageUrl: string): FeedItem[] {
  let base: URL;
  try { base = new URL(pageUrl); } catch { return []; }
  const host = base.hostname.replace(/^www\./i, '').toLowerCase();
  const out: FeedItem[] = [];
  const seen = new Set<string>();
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const attrs = m[1];
    const inner = m[2];
    const hm = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
    const href = (hm ? (hm[1] ?? hm[2] ?? hm[3] ?? '') : '').trim();
    if (!href || /^(#|javascript:|mailto:|tel:)/i.test(href)) continue;
    let u: URL;
    try { u = new URL(href, base); } catch { continue; }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') continue;
    if (u.hostname.replace(/^www\./i, '').toLowerCase() !== host) continue;
    u.hash = '';
    if (u.pathname === base.pathname) continue;
    const title = stripHtml(inner).replace(/\s+/g, ' ').trim();
    if (title.length < 25 || title.length > 240) continue;
    const segs = u.pathname.split('/').filter(Boolean);
    if (!segs.length || segs.some((s) => SKIP_SEG.test(s))) continue;
    const last = segs[segs.length - 1];
    if (last.length < 12 && !/\d{4}\/\d{1,2}\//.test(u.pathname)) continue;
    const key = u.toString();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ title, link: key, published: null, summary: null });
    if (out.length >= 80) break;
  }
  return out;
}

export async function fetchPage(url: string): Promise<FeedItem[]> {
  if (!isSafeFeedUrl(url)) throw new Error('unsafe or non-https page url');
  const html = await fetchText(url, { accept: 'text/html, application/xhtml+xml;q=0.9, */*;q=0.5' });
  if (!/^\s*<(?:!doctype|html|head|body)/i.test(html) && !/<html[\s>]/i.test(html.slice(0, 2000))) {
    throw new Error('this address did not return an HTML page');
  }
  const items = parsePage(html, url);
  if (!items.length) throw new Error('no article links found on this page (it may need JavaScript to render)');
  return items;
}

/** RSS/Atom link tags on a page, used during discovery. */
export function alternateFeeds(html: string, pageUrl: string): string[] {
  const out: string[] = [];
  const re = /<link\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const tag = m[0];
    if (!/rel\s*=\s*["']?[^"'>]*alternate/i.test(tag)) continue;
    if (!/type\s*=\s*["']application\/(?:rss|atom)\+xml/i.test(tag)) continue;
    const href = /href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
    const h = href ? (href[1] ?? href[2] ?? href[3] ?? '') : '';
    if (!h) continue;
    try {
      const u = new URL(h, pageUrl);
      if (u.protocol === 'https:') out.push(u.toString());
    } catch { /* ignore */ }
  }
  return [...new Set(out)];
}

// ───────────── Reading a configured source ─────────────

export interface Reader {
  text: TextReader;
  feed: (url: string) => Promise<FeedItem[]>;
}

export const defaultReader: Reader = {
  text: (u) => fetchText(u, { timeoutMs: 8000 }),
  feed: fetchFeed,
};

const looksFeed = (body: string) => /<(?:rss|feed|rdf:RDF)[\s>]/i.test(body.slice(0, 3000));
const looksSitemap = (body: string) => /<(?:urlset|sitemapindex)[\s>]/i.test(body.slice(0, 3000));
const looksHtml = (body: string) => /<html[\s>]|<a\b/i.test(body.slice(0, 5000));

export async function fetchSourceItems(type: CaptureType, url: string, read: TextReader = (u) => fetchText(u)): Promise<FeedItem[]> {
  if (type === 'rss') return fetchFeed(url);
  if (type === 'sitemap') return fetchSitemap(url, read);
  return fetchPage(url);
}

/** Read a source with an explicit type, or detect the type when 'auto'. Returns items found right now. */
export async function readSource(
  input: { url: string; type?: CaptureType | 'auto' },
  reader: Reader = defaultReader,
): Promise<{ type: CaptureType; items: FeedItem[] }> {
  const url = input.url;
  if (!isSafeFeedUrl(url)) throw new Error('Enter a public https address');
  const type = input.type ?? 'auto';
  if (type !== 'auto') {
    let items: FeedItem[];
    try {
      if (type === 'rss') items = await reader.feed(url);
      else if (type === 'sitemap') items = await fetchSitemap(url, reader.text);
      else items = parsePage(await reader.text(url), url);
    } catch (e) {
      throw new Error(readableError(e));
    }
    if (!items.length) throw new Error('no usable items found at this address');
    return { type, items };
  }
  let body: string;
  try { body = await reader.text(url); } catch (e) { throw new Error(readableError(e)); }
  if (looksFeed(body)) {
    let items: FeedItem[] = [];
    try { items = parseFeed(body); } catch { items = []; }
    if (!items.length) throw new Error('the feed has no items');
    return { type: 'rss', items };
  }
  if (looksSitemap(body)) {
    const items = await sitemapFromText(body, reader.text);
    if (!items.length) throw new Error('no usable article links found in sitemap');
    return { type: 'sitemap', items };
  }
  if (looksHtml(body)) {
    const items = parsePage(body, url);
    if (!items.length) throw new Error('no article links found on this page (it may need JavaScript to render)');
    return { type: 'page', items };
  }
  throw new Error('this address is not an RSS/Atom feed, a sitemap or an HTML page');
}

function readableError(e: unknown): string {
  const msg = String((e as Error)?.message ?? e ?? 'unknown error');
  if (/abort|timeout/i.test(msg)) return 'the site did not respond in time';
  if (/unsafe or non-https/i.test(msg)) return 'only public https addresses are allowed';
  return msg.slice(0, 200);
}

// ───────────── Discovery: find usable sources for an outlet website ─────────────

export interface DiscoveredSource {
  type: CaptureType;
  url: string;
  count: number;
  sample: string[];
}

export interface DiscoveryResult {
  website: string;
  suggested_name: string;
  sources: DiscoveredSource[];
  tried: number;
}

export function hostOf(url: string | null | undefined): string {
  if (!url) return '';
  try { return new URL(url).hostname.replace(/^www\./i, '').toLowerCase(); } catch { return ''; }
}

export function normalizeSourceUrl(raw: string): string | null {
  let s = raw.trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  try {
    const u = new URL(s);
    if (u.protocol === 'http:') u.protocol = 'https:';
    if (u.protocol !== 'https:') return null;
    u.hash = '';
    const out = u.toString();
    return isSafeFeedUrl(out) ? out : null;
  } catch {
    return null;
  }
}

export function suggestNameFromUrl(url: string): string {
  const host = hostOf(url);
  if (!host) return '';
  const first = host.split('.')[0].replace(/[-_]+/g, ' ').trim();
  return first ? first.replace(/\b\w/g, (ch) => ch.toUpperCase()) : '';
}

const FEED_PATH = /\.(xml|rss|atom)$/i;
const FEED_DIR = /\/(feed|rss|atom)\/?$/i;

export async function discoverSources(input: string, reader: Reader = defaultReader): Promise<DiscoveryResult> {
  const website = normalizeSourceUrl(input);
  if (!website) throw new Error('Enter a public website or feed address (https)');
  const u = new URL(website);
  const origin = u.origin;
  const suggested_name = suggestNameFromUrl(website);
  const found = new Map<string, DiscoveredSource>();
  const add = (type: CaptureType, url: string, items: FeedItem[]) => {
    const key = `${type}|${url.replace(/\/+$/, '')}`;
    if (found.has(key) || !items.length) return;
    found.set(key, { type, url, count: items.length, sample: items.slice(0, 3).map((i) => i.title) });
  };

  const candidates: string[] = [];
  let hasRss = false;
  let pageHtml: string | null = null;

  // 1. Read the address the user gave us. It may be a feed, a sitemap or an HTML page.
  try {
    const body = await reader.text(website);
    if (looksFeed(body)) {
      try { const items = parseFeed(body); add('rss', website, items); if (items.length) hasRss = true; } catch { /* ignore */ }
    } else if (looksSitemap(body)) {
      add('sitemap', website, await sitemapFromText(body, reader.text));
    } else if (looksHtml(body)) {
      pageHtml = body;
      add('page', website, parsePage(body, website));
      candidates.push(...alternateFeeds(body, website).slice(0, 4));
    }
  } catch { /* fall through to the common locations below */ }

  // 2. If it is a page, also try the common feed locations on the same site.
  if (!FEED_PATH.test(u.pathname) && !FEED_DIR.test(u.pathname)) {
    const guesses = [
      website !== origin + '/' ? website : '',
      `${origin}/feed`, `${origin}/feed/`, `${origin}/rss`, `${origin}/rss.xml`, `${origin}/feed.xml`,
      `${origin}/atom.xml`, `${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`, `${origin}/news-sitemap.xml`,
    ].filter((g) => g && g !== website);
    candidates.push(...guesses);
  }

  // 3. Probe candidates in a small pool. Stop as soon as an RSS/Atom feed is found (it is the cleanest source).
  const queue = [...new Set(candidates)];
  let tried = 1;
  let next = 0;
  const MAX_PROBES = 9;
  const worker = async () => {
    while (!hasRss && next < queue.length && tried <= MAX_PROBES) {
      const url = queue[next++];
      if (found.has(`rss|${url}`) || found.has(`sitemap|${url}`)) continue;
      tried++;
      try {
        const body = await reader.text(url);
        if (looksFeed(body)) {
          let items: FeedItem[] = [];
          try { items = parseFeed(body); } catch { items = []; }
          if (items.length) { add('rss', url, items); hasRss = true; return; }
        } else if (looksSitemap(body)) {
          const items = await sitemapFromText(body, reader.text);
          if (items.length) add('sitemap', url, items);
        }
      } catch { /* a missing guess is expected */ }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker));

  // 4. Prefer RSS, then sitemap, then the public page. A thin sitemap loses to a page that lists real headlines.
  const order: Record<CaptureType, number> = { rss: 0, sitemap: 1, page: 2 };
  const page = found.get(`page|${website.replace(/\/+$/, '')}`);
  let sources = [...found.values()].filter((s) => !(s.type === 'sitemap' && page && s.count < 5));
  sources = sources.sort((a, b) => order[a.type] - order[b.type] || b.count - a.count);
  return { website, suggested_name, sources, tried };
}

// ───────────── Health ─────────────

export interface SourceHealthRow {
  feed_url: string | null;
  feed_enabled: number | boolean;
  feed_last_error: string | null;
  feed_last_success_at: string | null;
  feed_last_attempt_at: string | null;
  feed_consecutive_failures: number;
}

/** A capture that last succeeded more than 26 hours ago is treated as stale (cron runs every 15 minutes). */
export const STALE_AFTER_MS = 26 * 3600_000;

export function sourceHealth(o: SourceHealthRow, now = Date.now()): { health: 'none' | 'paused' | 'failing' | 'degraded' | 'ok' | 'pending'; stale: boolean } {
  if (!o.feed_url) return { health: 'none', stale: false };
  if (!o.feed_enabled) return { health: 'paused', stale: false };
  const stale = !!o.feed_last_success_at && now - Date.parse(o.feed_last_success_at) > STALE_AFTER_MS;
  if (o.feed_consecutive_failures >= 3) return { health: 'failing', stale };
  if (o.feed_last_error) return { health: 'degraded', stale };
  if (o.feed_last_success_at) return { health: stale ? 'degraded' : 'ok', stale };
  return { health: 'pending', stale };
}
