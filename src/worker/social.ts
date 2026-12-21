// Social post links (start with social only).
// We read the public page the link points to and take its Open Graph tags:
// title, description, author and publish time. We do not log in, we do not bypass
// a platform block, and we store only a short excerpt. If the platform hides the
// text, the save fails with a clear message so the user can paste the text by hand.
//
// Onion links (.onion) cannot be reached from Cloudflare Workers directly.
// We route them through a public Tor-to-HTTP gateway (tor2web style) and read
// only the page's Open Graph tags. The gateway can see the request, so it is
// for public post metadata only.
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

/** Default Tor-to-HTTP gateway domain. It maps <key>.onion to <key>.<gateway>. */
export const ONION_GATEWAY_DEFAULT = 'tor2web.to';
/** tor2web.to shows a notice page until this cookie is set. */
export const ONION_GATEWAY_COOKIE = 'pst=1';

const ONION_HOST_RE = /^(?:[a-z2-7]{16}|[a-z2-7]{56})\.onion$/;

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

export function detectOnionSite(raw: string): SocialPlatform | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const h = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!ONION_HOST_RE.test(h)) return null;
  return { id: 'onion', label: 'Onion site' };
}

// Turn an .onion link into the matching Tor-to-HTTP gateway link.
// e.g. http://<56 chars>.onion/page  ->  https://<56 chars>.onion.ws/page
export function toOnionGatewayUrl(raw: string, gateway: string = ONION_GATEWAY_DEFAULT): string {
  if (!detectOnionSite(raw)) throw new Error('This link is not an onion site link');
  const u = new URL(raw.trim());
  const key = u.hostname.toLowerCase().replace(/\.$/, '').replace(/\.onion$/, '');
  const g = gateway.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(g)) throw new Error('ONION_GATEWAY is not a valid gateway domain');
  const path = u.pathname && u.pathname !== '/' ? u.pathname : '/';
  return `https://${key}.${g}${path}${u.search}`;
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

export function extractDescription(html: string, max = 2000): string | null {
  const raw = meta(html, ["description", "og:description", "twitter:description"]);
  if (!raw) return null;
  const cleaned = cleanShort(raw, max);
  return cleaned || null;
}

function decode(s: string): string {
  return stripHtml(s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0*39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(0x10ffff, Number(n)))));
}

function cleanShort(s: string | null, max = 400): string {
  if (!s) return '';
  return stripHtml(s).replace(/\s+/g, ' ').trim().slice(0, max);
}

export function previewFromHtml(html: string, platform: SocialPlatform, fallbackTitle: string): SocialPreview {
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
    else if (author) title = `${fallbackTitle} by ${author}`;
    else title = fallbackTitle;
  }
  const snippet = ogDesc || (ogTitle && ogDesc !== ogTitle ? ogDesc : null);
  return { platform, title: title.slice(0, 400), snippet: snippet || null, author, published };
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
  return previewFromHtml(html, platform, `${platform.label} post`);
}

// Read an .onion page through a Tor-to-HTTP gateway and take its Open Graph tags.
export async function fetchOnionPreview(
  url: string,
  gateway: string = ONION_GATEWAY_DEFAULT,
  fetcher: (url: string) => Promise<string> = (u) => fetchText(u, { timeoutMs: 12000, accept: 'text/html, application/xhtml+xml;q=0.9, */*;q=0.5', headers: { cookie: ONION_GATEWAY_COOKIE } }),
): Promise<SocialPreview> {
  const platform = detectOnionSite(url);
  if (!platform) throw new Error('This link is not an onion site link');
  const via = toOnionGatewayUrl(url, gateway);
  if (!isSafeFeedUrl(via)) throw new Error('Only public https gateway links are allowed');
  let html: string;
  try {
    html = await fetcher(via);
  } catch (e) {
    const msg = String((e as Error)?.message ?? e ?? 'unknown error');
    throw new Error(`The onion gateway could not read this link (${msg.slice(0, 120)}). The onion site may be offline. You can still save it as a clipping with source type Dark web.`);
  }
  if (!/<html[\s>]|<head[\s>]/i.test(html.slice(0, 5000))) throw new Error('The onion gateway did not return a readable page. You can still save it as a clipping with source type Dark web.');
  const host = new URL(url.trim()).hostname.toLowerCase().replace(/\.onion$/, '');
  return previewFromHtml(html, platform, `Onion site ${host.slice(0, 12)}…`);
}
