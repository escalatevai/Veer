// Social post links (start with social only).
// We read the public page the link points to and take its Open Graph tags:
// title, description, author and publish time. We do not log in, we do not bypass
// a platform block, and we store only a short excerpt. If the platform hides the
// text, the save fails with a clear message so the user can paste the text by hand.
import { fetchText } from './sources';
import { isSafeFeedUrl } from './net';
import { stripHtml } from '../shared/text';

export interface SocialPlatform {
  id: string;
  label: string;
}

const HOSTS: { match: (h: string) => boolean; id: string; label: string }[] = [
  { match: (h) => h === 'x.com' || h === 'twitter.com', id: 'x', label: 'X (Twitter)' },
  { match: (h) => h === 'facebook.com' || h === 'fb.watch' || h === 'fb.com', id: 'facebook', label: 'Facebook' },
  { match: (h) => h === 'instagram.com', id: 'instagram', label: 'Instagram' },
  { match: (h) => h === 'tiktok.com', id: 'tiktok', label: 'TikTok' },
  { match: (h) => h === 'youtube.com' || h === 'youtu.be', id: 'youtube', label: 'YouTube' },
  { match: (h) => h === 'reddit.com', id: 'reddit', label: 'Reddit' },
  { match: (h) => h === 'linkedin.com', id: 'linkedin', label: 'LinkedIn' },
];

const CHAT_HOSTS: { match: (h: string) => boolean; id: string; label: string }[] = [
  { match: (h) => h === 't.me' || h === 'telegram.me', id: 'telegram', label: 'Telegram' },
];

export function detectSocialPlatform(raw: string): SocialPlatform | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const h = u.hostname.toLowerCase().replace(/^www\./, '');
  for (const p of HOSTS) if (p.match(h)) return { id: p.id, label: p.label };
  return null;
}

export function detectChatPlatform(raw: string): SocialPlatform | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const h = u.hostname.toLowerCase().replace(/^www\./, '');
  for (const p of CHAT_HOSTS) if (p.match(h)) return { id: p.id, label: p.label };
  return null;
}

export interface SocialPreview {
  platform: SocialPlatform;
  title: string;
  snippet: string | null;
  author: string | null;
  published: string | null;
}

function meta(html: string, names: string[]): string | null {
  for (const name of names) {
    // property="og:title" content="..." and content="..." property="og:title"
    const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*>`, 'i');
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${name}["']`, 'i');
    const m2 = html.match(re2);
    if (m2) return decode(m2[1]);
    const tag = html.match(re1);
    if (tag) {
      const c = tag[0].match(/content=["']([^"']*)["']/i);
      if (c) return decode(c[1]);
    }
  }
  return null;
}

function decode(s: string): string {
  return stripHtml(s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0*39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(0x10ffff, Number(n)))));
}

function cleanShort(s: string | null, max = 400): string {
  if (!s) return '';
  return stripHtml(s).replace(/\s+/g, ' ').trim().slice(0, max);
}

export async function fetchSocialPreview(url: string, fetcher: (url: string) => Promise<string> = (u) => fetchText(u, { timeoutMs: 8000, accept: 'text/html, application/xhtml+xml;q=0.9, */*;q=0.5' })): Promise<SocialPreview> {
  const platform = detectSocialPlatform(url) ?? detectChatPlatform(url);
  if (!platform) throw new Error('This link is not a supported social or chat post link');
  if (!isSafeFeedUrl(url)) throw new Error('Only public https links are allowed');
  let html: string;
  try {
    html = await fetcher(url);
  } catch (e) {
    const msg = String((e as Error)?.message ?? e ?? 'unknown error');
    if (/HTTP 403|HTTP 401|HTTP 429/i.test(msg)) throw new Error(`${platform.label} hid this post from public tools. Paste the post text by hand instead (add a clipping with source type Social).`);
    throw new Error(`Could not read this ${platform.label} link: ${msg.slice(0, 160)}`);
  }
  if (!/<html[\s>]|<head[\s>]/i.test(html.slice(0, 5000))) throw new Error(`${platform.label} did not return a readable page`);
  const ogTitle = cleanShort(meta(html, ['og:title', 'twitter:title']));
  const ogDesc = cleanShort(meta(html, ['og:description', 'twitter:description', 'description']), 2000);
  const authorRaw = meta(html, ['article:author', 'author', 'twitter:creator', 'og:site_name']);
  const author = authorRaw ? cleanShort(authorRaw, 150) || null : null;
  const pub = meta(html, ['article:published_time', 'article:published', 'og:published_time', 'twitter:published']);
  const published = pub && !Number.isNaN(Date.parse(pub)) ? new Date(pub).toISOString() : null;
  // Title: prefer the real post title. Fall back to a clear label so the row is still useful.
  let title = ogTitle;
  if (!title) {
    if (ogDesc) title = ogDesc.slice(0, 120);
    else if (author) title = `${platform.label} post by ${author}`;
    else title = `${platform.label} post`;
  }
  const snippet = ogDesc || (ogTitle && ogDesc !== ogTitle ? ogDesc : null);
  return { platform, title: title.slice(0, 400), snippet: snippet || null, author, published };
}
