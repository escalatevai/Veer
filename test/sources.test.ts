import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDb } from './d1shim.ts';
import { runIngest } from '../src/worker/ingest.ts';
import {
  alternateFeeds,
  discoverSources,
  parseFeed,
  parsePage,
  parseSitemap,
  readSource,
  sourceHealth,
  type Reader,
} from '../src/worker/sources.ts';
import { uid } from '../src/worker/db.ts';

test('sitemap: urlset entries become items; index entries are followed; slugs become titles', async () => {
  const urlset = `<?xml version="1.0"?>
    <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
      <url><loc>https://news.my/news/2026/12/petronas-posts-record-quarterly-profit</loc><lastmod>2026-12-15T10:00:00Z</lastmod></url>
      <url><loc>https://news.my/news/2026/12/another-headline-from-slug-only</loc><lastmod>2026-12-14T10:00:00Z</lastmod></url>
      <url><loc>https://news.my/exchange-rates</loc><lastmod>2026-12-15T10:00:00Z</lastmod></url>
      <url><loc>https://news.my/</loc><lastmod>2026-12-15T10:00:00Z</lastmod></url>
    </urlset>`;
  const parsed = parseSitemap(urlset);
  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.items[0].title, 'Petronas posts record quarterly profit');
  assert.equal(parsed.items[0].link, 'https://news.my/news/2026/12/petronas-posts-record-quarterly-profit');

  const index = `<sitemapindex><sitemap><loc>https://news.my/post-sitemap.xml</loc></sitemap></sitemapindex>`;
  assert.deepEqual(parseSitemap(index).index, ['https://news.my/post-sitemap.xml']);

  // Following an index: only child sitemaps are read, and the news sitemap keeps its declared headline.
  const files: Record<string, string> = {
    'https://news.my/sitemap.xml': index,
    'https://news.my/post-sitemap.xml': urlset.replace('<url><loc>https://news.my/</loc><lastmod>2026-12-15T10:00:00Z</lastmod></url>', ''),
  };
  const reader: Reader = {
    text: async (u) => { if (files[u]) return files[u]; throw new Error('HTTP 404'); },
    feed: async () => [],
  };
  const r = await readSource({ url: 'https://news.my/sitemap.xml', type: 'auto' }, reader);
  assert.equal(r.type, 'sitemap');
  assert.equal(r.items.length, 2);
});

test('public page: article links are kept, navigation and external links are dropped', () => {
  const html = `<html><body>
    <nav><a href="/tag/petronas">Tag: petronas</a><a href="/about-us">About us and our company</a></nav>
    <a href="/news/2026/12/petronas-posts-record-quarterly-profit">Petronas posts record quarterly profit on strong refining margins</a>
    <a href="/news/2026/12/petronas-posts-record-quarterly-profit#comments">Petronas posts record quarterly profit on strong refining margins</a>
    <a href="https://other.my/news/some-long-story-headline-here">Another outlet story that should not be captured</a>
    <a href="javascript:void(0)">Petronas posts record quarterly profit on strong refining margins</a>
    <a href="/news/2026/12/short">Too short</a>
    <a href="/news/2026/12/bernama-says-ringgit-steady-against-dollar">Bernama says ringgit steady against dollar</a>
  </body></html>`;
  const items = parsePage(html, 'https://news.my/news');
  assert.equal(items.length, 2);
  assert.equal(items[0].link, 'https://news.my/news/2026/12/petronas-posts-record-quarterly-profit');
  assert.equal(items[1].title, 'Bernama says ringgit steady against dollar');
  assert.equal(items[0].link, 'https://news.my/news/2026/12/petronas-posts-record-quarterly-profit');
});

test('discovery: finds an RSS feed advertised on the page before guessing other paths', async () => {
  const pages: Record<string, string> = {
    'https://news.my/': `<html><head><link rel="alternate" type="application/rss+xml" title="Feed" href="/rss"></head>
      <body><a href="/news/2026/12/a-really-long-article-headline-here">A really long article headline here</a></body></html>`,
    'https://news.my/rss': `<rss><channel><item><title>Headline one from the feed</title><link>https://news.my/a</link><pubDate>Tue, 15 Dec 2026 08:00:00 GMT</pubDate></item></channel></rss>`,
  };
  const calls: string[] = [];
  const reader: Reader = {
    text: async (u) => { calls.push(u); if (pages[u]) return pages[u]; throw new Error('HTTP 404'); },
    feed: async () => [],
  };
  const r = await discoverSources('news.my', reader);
  assert.equal(r.website, 'https://news.my/');
  assert.equal(r.sources[0].type, 'rss');
  assert.equal(r.sources[0].url, 'https://news.my/rss');
  assert.equal(r.sources[0].count, 1);
  assert.equal(r.sources[0].sample[0], 'Headline one from the feed');
  assert.ok(r.sources.some((s) => s.type === 'page'));
  assert.equal(alternateFeeds(pages['https://news.my/'], 'https://news.my/')[0], 'https://news.my/rss');
});

test('discovery: a site with only a sitemap yields the sitemap option; a page-only site yields the page', async () => {
  const sitemap = `<urlset><url><loc>https://shop.my/news/2026/12/shop-my-launches-new-service-today</loc><lastmod>2026-12-15T10:00:00Z</lastmod></url></urlset>`;
  const page = `<html><body><a href="/news/2026/12/shop-my-launches-new-service-today">Shop.my launches new service today for small businesses</a></body></html>`;
  const reader: Reader = {
    text: async (u) => {
      if (u === 'https://shop.my/') return page;
      if (u === 'https://shop.my/sitemap.xml') return sitemap;
      throw new Error('HTTP 404');
    },
    feed: async () => [],
  };
  const r = await discoverSources('https://shop.my', reader);
  assert.deepEqual(r.sources.map((s) => s.type), ['sitemap', 'page']);
});

test('readSource auto-detects feed, sitemap and page, and rejects unknown content', async () => {
  const rss = `<rss><channel><item><title>Petronas headline from RSS</title><link>https://x.my/1</link></item></channel></rss>`;
  const reader: Reader = {
    text: async (u) => {
      if (u === 'https://x.my/feed') return rss;
      if (u === 'https://x.my/page') return `<html><body><a href="/news/2026/12/this-is-a-long-article-headline-for-testing">This is a long article headline for testing</a></body></html>`;
      return 'plain text, not a source';
    },
    feed: async (u) => parseFeed(rss),
  };
  assert.equal((await readSource({ url: 'https://x.my/feed' }, reader)).type, 'rss');
  assert.equal((await readSource({ url: 'https://x.my/page' }, reader)).type, 'page');
  await assert.rejects(() => readSource({ url: 'https://x.my/other' }, reader), /not an RSS\/Atom feed/);
  await assert.rejects(() => readSource({ url: 'http://localhost/feed' }, reader), /https/);
});

test('health: ok, degraded, failing, paused, pending and stale are distinct', () => {
  const now = Date.parse('2026-12-16T12:00:00Z');
  const base = {
    feed_url: 'https://x.my/rss', feed_enabled: 1, feed_last_error: null, feed_last_success_at: '2026-12-16T11:00:00Z',
    feed_last_attempt_at: '2026-12-16T11:45:00Z', feed_consecutive_failures: 0,
  };
  assert.equal(sourceHealth(base, now).health, 'ok');
  assert.equal(sourceHealth({ ...base, feed_last_error: 'HTTP 503', feed_consecutive_failures: 1 }, now).health, 'degraded');
  assert.equal(sourceHealth({ ...base, feed_last_error: 'HTTP 503', feed_consecutive_failures: 3 }, now).health, 'failing');
  assert.equal(sourceHealth({ ...base, feed_enabled: 0 }, now).health, 'paused');
  assert.equal(sourceHealth({ ...base, feed_last_success_at: null }, now).health, 'pending');
  const stale = sourceHealth({ ...base, feed_last_success_at: '2026-12-14T00:00:00Z' }, now);
  assert.equal(stale.health, 'degraded');
  assert.equal(stale.stale, true);
  assert.equal(sourceHealth({ ...base, feed_url: null }, now).health, 'none');
});

test('capture runner reads a public page source and records failures for a broken one', async () => {
  const db = makeDb();
  const ws = uid();
  await db.prepare('INSERT INTO workspaces (id,name,created_at) VALUES (?,?,?)').bind(ws, 'T', new Date().toISOString()).run();
  const mk = (id: string, name: string, url: string, type: string) =>
    db.prepare(`INSERT INTO outlets (id,workspace_id,name,kind,languages,feed_url,capture_type,feed_enabled,created_at) VALUES (?,?,?,?,?,?,?,1,?)`)
      .bind(id, ws, name, 'online', '["en"]', url, type, new Date().toISOString()).run();
  await mk('p1', 'Page Daily', 'https://page.my/news', 'page');
  await mk('s1', 'Broken Sitemap', 'https://broken.my/sitemap.xml', 'sitemap');

  const html = `<html><body>
    <a href="/news/2026/12/petronas-posts-record-quarterly-profit">Petronas posts record quarterly profit on strong margins</a>
    <a href="/news/2026/12/ringgit-steady-against-dollar-today">Ringgit steady against the dollar today, dealers say</a>
  </body></html>`;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const u = String(input);
    if (u === 'https://page.my/news') return new Response(html, { status: 200, headers: { 'content-type': 'text/html' } });
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
  try {
    const s = await runIngest(db, { trigger: 'manual' });
    assert.equal(s.feedsAttempted, 2);
    assert.equal(s.feedsFailed, 1);
    assert.equal(s.itemsNew, 2);
    const page = await db.prepare(`SELECT feed_last_error, feed_last_success_at, feed_consecutive_failures FROM outlets WHERE id = 'p1'`).first<any>();
    assert.equal(page.feed_last_error, null);
    assert.ok(page.feed_last_success_at);
    const broken = await db.prepare(`SELECT feed_last_error, feed_consecutive_failures FROM outlets WHERE id = 's1'`).first<any>();
    assert.match(broken.feed_last_error, /HTTP 404/);
    assert.equal(broken.feed_consecutive_failures, 1);
    const { results: events } = await db.prepare('SELECT outlet_id, status, capture_type, items_seen, error FROM source_events WHERE workspace_id = ? ORDER BY outlet_id').bind(ws).all<any>();
    assert.equal(events.length, 2);
    const ok = events.find((e) => e.outlet_id === 'p1');
    assert.equal(ok.status, 'ok');
    assert.equal(ok.capture_type, 'page');
    assert.equal(ok.items_seen, 2);
    const bad = events.find((e) => e.outlet_id === 's1');
    assert.equal(bad.status, 'failed');
    assert.equal(bad.capture_type, 'sitemap');
    assert.match(bad.error, /HTTP 404/);
    const arts = await db.prepare('SELECT outlet_name, origin FROM articles WHERE workspace_id = ?').bind(ws).all<any>();
    assert.equal(arts.results.length, 2);
    assert.ok(arts.results.every((a) => a.outlet_name === 'Page Daily' && a.origin === 'feed'));
  } finally {
    globalThis.fetch = realFetch;
  }
});
