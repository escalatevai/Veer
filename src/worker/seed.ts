import type { OutletKind } from './ingest';
import { nowIso, uid } from './db';

interface Starter {
  name: string;
  kind: OutletKind;
  languages: string[];
  website: string;
  // Public feed or listing page that Veer can read. No feed means the outlet stays manual-only.
  feedUrl?: string;
  captureType?: 'rss' | 'sitemap' | 'page';
}

// Names, sites and public sources. Starter outlets with a source start live capture on the next
// cron run. Nothing here is marked verified; confirm each publisher's feed and terms.
const STARTER: Starter[] = [
  { name: 'The Star', kind: 'online', languages: ['en'], website: 'https://www.thestar.com.my' },
  { name: 'New Straits Times', kind: 'online', languages: ['en'], website: 'https://www.nst.com.my', feedUrl: 'https://www.nst.com.my/feed' },
  { name: 'The Edge Malaysia', kind: 'online', languages: ['en'], website: 'https://theedgemalaysia.com' },
  { name: 'Malay Mail', kind: 'online', languages: ['en'], website: 'https://www.malaymail.com', feedUrl: 'https://www.malaymail.com/feed/rss' },
  { name: 'Free Malaysia Today', kind: 'online', languages: ['en', 'ms'], website: 'https://www.freemalaysiatoday.com', feedUrl: 'https://www.freemalaysiatoday.com/feed/' },
  { name: 'Malaysiakini', kind: 'online', languages: ['en', 'ms', 'zh'], website: 'https://www.malaysiakini.com' },
  { name: 'The Vibes', kind: 'online', languages: ['en'], website: 'https://www.thevibes.com', feedUrl: 'https://www.thevibes.com/rss' },
  { name: 'The Sun', kind: 'online', languages: ['en'], website: 'https://thesun.my', feedUrl: 'https://thesun.my/feed/' },
  { name: 'Bernama', kind: 'wire', languages: ['en', 'ms', 'zh'], website: 'https://www.bernama.com' },
  { name: 'Berita Harian', kind: 'online', languages: ['ms'], website: 'https://www.bharian.com.my', feedUrl: 'https://www.bharian.com.my/feed' },
  { name: 'Harian Metro', kind: 'online', languages: ['ms'], website: 'https://www.hmetro.com.my', feedUrl: 'https://www.hmetro.com.my/feed' },
  { name: 'Utusan Malaysia', kind: 'online', languages: ['ms'], website: 'https://www.utusan.com.my', feedUrl: 'https://www.utusan.com.my/feed/' },
  { name: 'Sinar Harian', kind: 'online', languages: ['ms'], website: 'https://www.sinarharian.com.my', feedUrl: 'https://www.sinarharian.com.my/', captureType: 'page' },
  { name: 'Kosmo!', kind: 'online', languages: ['ms'], website: 'https://www.kosmo.com.my', feedUrl: 'https://www.kosmo.com.my/feed/' },
  { name: 'Sin Chew Daily (星洲日报)', kind: 'online', languages: ['zh'], website: 'https://www.sinchew.com.my' },
  { name: 'China Press (中国报)', kind: 'online', languages: ['zh'], website: 'https://www.chinapress.com.my' },
  { name: 'Oriental Daily (东方日报)', kind: 'online', languages: ['zh'], website: 'https://www.orientaldaily.com.my' },
  { name: 'Nanyang Siang Pau (南洋商报)', kind: 'online', languages: ['zh'], website: 'https://www.enanyang.my' },
  { name: 'Guang Ming Daily (光明日报)', kind: 'online', languages: ['zh'], website: 'https://guangming.com.my', feedUrl: 'https://guangming.com.my/sitemap.xml', captureType: 'sitemap' },
  { name: 'Astro Awani', kind: 'broadcast', languages: ['ms', 'en'], website: 'https://www.astroawani.com', feedUrl: 'https://www.astroawani.com/rss/latest/public' },
  { name: 'RTM', kind: 'broadcast', languages: ['ms', 'en'], website: 'https://www.rtm.gov.my', feedUrl: 'https://berita.rtm.gov.my/feed/' },
  { name: 'BFM 89.9', kind: 'broadcast', languages: ['en'], website: 'https://www.bfm.my' },
  { name: 'Tamil Nesan', kind: 'print', languages: ['ta'], website: '' },
  { name: 'Malaysia Nanban', kind: 'print', languages: ['ta'], website: '' },
];

export const STARTER_OUTLETS = STARTER;

// A fixed demo/id placeholder used by the sign-up guard so the first real account
// can bootstrap the install without treating this placeholder as a real user.
export const OPEN_USER = { id: '00000000-0000-0000-0000-000000000001' };

export async function seedStarterOutlets(db: D1Database, wsId: string): Promise<number> {
  const stmts = STARTER.map((o) =>
    db
      .prepare(
        `INSERT OR IGNORE INTO outlets (id, workspace_id, name, kind, languages, website, feed_url, capture_type, feed_enabled, info_source, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .bind(
        uid(), wsId, o.name, o.kind, JSON.stringify(o.languages), o.website || null,
        o.feedUrl ?? null, o.captureType ?? 'rss', o.feedUrl ? 1 : 0,
        o.feedUrl ? 'Veer starter list with public source (not verified)' : 'Veer starter list: name/site only, not verified',
        nowIso(),
      ),
  );
  await db.batch(stmts);
  return STARTER.length;
}
