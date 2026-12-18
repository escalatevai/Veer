import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDb } from './d1shim.ts';
import { uid } from '../src/worker/db.ts';
import { insertArticle, loadCandidates } from '../src/worker/ingest.ts';
import { fetchSocialPreview, detectSocialPlatform, detectChatPlatform, detectOnionSite, toOnionGatewayUrl, fetchOnionPreview } from '../src/worker/social.ts';
import { buildFilter, searchStories } from '../src/worker/search.ts';

test('detectSocialPlatform accepts social hosts and rejects others', () => {
  assert.equal(detectSocialPlatform('https://x.com/astroawani/status/123')?.id, 'x');
  assert.equal(detectSocialPlatform('https://www.facebook.com/astroawani/posts/123')?.id, 'facebook');
  assert.equal(detectSocialPlatform('https://www.instagram.com/p/abc/')?.id, 'instagram');
  assert.equal(detectSocialPlatform('https://www.tiktok.com/@a/video/1')?.id, 'tiktok');
  assert.equal(detectSocialPlatform('https://www.thestar.com.my/news/1'), null);
  assert.equal(detectSocialPlatform('http://x.com/a/status/1'), null);
  assert.equal(detectChatPlatform('https://t.me/channel/12')?.id, 'telegram');
  assert.equal(detectChatPlatform('https://x.com/a/status/1'), null);
});

test('fetchSocialPreview reads title, text, author and time from Open Graph tags', async () => {
  const html = `<html><head>
    <meta property="og:title" content="Acme recalls batch 7 &amp; apologises">
    <meta property="og:description" content="We are sorry. Refunds open today.">
    <meta name="author" content="Acme Malaysia">
    <meta property="article:published_time" content="2026-12-18T09:30:00+08:00">
  </head><body></body></html>`;
  const p = await fetchSocialPreview('https://x.com/acme/status/123', async () => html);
  assert.equal(p.platform.label, 'X (Twitter)');
  assert.equal(p.title, 'Acme recalls batch 7 & apologises');
  assert.equal(p.snippet, 'We are sorry. Refunds open today.');
  assert.equal(p.author, 'Acme Malaysia');
  assert.equal(p.published, '2026-12-18T01:30:00.000Z');
});

test('fetchSocialPreview gives a clear message when the platform blocks reading', async () => {
  await assert.rejects(
    () => fetchSocialPreview('https://www.facebook.com/a/posts/1', async () => { throw new Error('HTTP 403'); }),
    /Facebook hid this post from public tools/,
  );
  await assert.rejects(
    () => fetchSocialPreview('https://www.thestar.com.my/news/1', async () => '<html></html>'),
    /not a supported social or chat post link/,
  );
});

test('source_type is stored on articles and filters search results', async () => {
  const db = makeDb();
  const ws = uid();
  await db.prepare('INSERT INTO workspaces (id,name,created_at) VALUES (?,?,?)').bind(ws, 'Acme', new Date().toISOString()).run();
  const c = await loadCandidates(db, ws);
  const r1 = await insertArticle(db, ws, {
    outletName: 'X (Twitter)', kind: 'social', origin: 'manual', url: 'https://x.com/acme/status/9',
    title: 'Acme recall notice on X', snippet: 'We are sorry about batch 7', sourceType: 'social', author: 'Acme Malaysia',
    publishedAt: '2026-12-18T01:30:00.000Z',
  } as never, c);
  const r2 = await insertArticle(db, ws, {
    outletName: 'The Star', kind: 'online', origin: 'manual', url: 'https://example.my/acme',
    title: 'Acme recall notice in the news',
  } as never, c);
  assert.equal(r1.status, 'inserted');
  assert.equal(r2.status, 'inserted');
  const social = await db.prepare('SELECT source_type, author, published_at FROM articles WHERE id = ?').bind(r1.id).first<any>();
  assert.equal(social.source_type, 'social');
  assert.equal(social.author, 'Acme Malaysia');
  assert.equal(social.published_at, '2026-12-18T01:30:00.000Z');
  const news = await db.prepare('SELECT source_type, author FROM articles WHERE id = ?').bind(r2.id).first<any>();
  assert.equal(news.source_type, 'news');
  assert.equal(news.author, null);

  const b = await buildFilter(db, ws, { sourceTypes: ['social'] });
  const res = await searchStories(db, ws, { sourceTypes: ['social'] }, { limit: 10, offset: 0 }, false);
  assert.equal(b.where.includes('a.source_type IN'), true);
  assert.equal(res.total, 1);
  assert.equal(res.rows[0].source_type, 'social');
  assert.equal(res.rows[0].author, 'Acme Malaysia');
});

test('detectOnionSite accepts valid v3 onion links over http or https and rejects others', () => {
  const key = 'a'.repeat(56);
  assert.equal(detectOnionSite(`http://${key}.onion/posts/1`)?.id, 'onion');
  assert.equal(detectOnionSite(`https://${key}.onion/`)?.id, 'onion');
  assert.equal(detectOnionSite('http://short.onion/'), null);
  assert.equal(detectOnionSite(`http://${'1'.repeat(16)}.onion/`), null);
  assert.equal(detectOnionSite('https://x.com/a/status/1'), null);
  assert.equal(detectOnionSite('file://abc.onion/a'), null);
});

test('toOnionGatewayUrl routes an onion link through the gateway domain', () => {
  const key = 'b'.repeat(56);
  assert.equal(toOnionGatewayUrl(`http://${key}.onion/posts/1?x=2`), `https://${key}.tor2web.to/posts/1?x=2`);
  assert.equal(toOnionGatewayUrl(`https://${key}.onion/`, 'https://example.org/'), `https://${key}.example.org/`);
  assert.throws(() => toOnionGatewayUrl('https://example.com/a', 'onion.ws'), /not an onion site link/);
  assert.throws(() => toOnionGatewayUrl(`http://${key}.onion/`, 'bad gateway'), /not a valid gateway domain/);
});

test('fetchOnionPreview reads the onion page through the gateway and parses its tags', async () => {
  const key = 'c'.repeat(56);
  let asked = '';
  const html = `<html><head>
    <meta property="og:title" content="Leak claim about Acme">
    <meta property="og:description" content="A forum post says batch 7 failed.">
    <meta name="author" content="anon99">
    <meta property="article:published_time" content="2026-12-17T22:00:00Z">
  </head><body></body></html>`;
  const p = await fetchOnionPreview(`http://${key}.onion/thread/9`, 'onion.ws', async (u) => { asked = u; return html; });
  assert.equal(asked, `https://${key}.onion.ws/thread/9`);
  assert.equal(p.platform.label, 'Onion site');
  assert.equal(p.title, 'Leak claim about Acme');
  assert.equal(p.snippet, 'A forum post says batch 7 failed.');
  assert.equal(p.author, 'anon99');
  assert.equal(p.published, '2026-12-17T22:00:00.000Z');
  await assert.rejects(
    () => fetchOnionPreview(`http://${key}.onion/x`, 'onion.ws', async () => { throw new Error('HTTP 502'); }),
    /onion gateway could not read this link/,
  );
});
