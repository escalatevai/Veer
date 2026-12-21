export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  /** Optional: set to "true" in wrangler vars to allow open sign-up of new workspaces. */
  ALLOW_SIGNUP?: string;
  /** Realtime fan-out: one Durable Object per workspace. */
  HUB: DurableObjectNamespace;
  /** Workers AI. Optional so the app still runs where the binding is unavailable. */
  AI?: import('./ai').AiBinding;
  AI_EMBED_MODEL?: string;
  AI_MERGE_THRESHOLD?: string;
  /** Per-feature Workers AI model ids (see DEFAULT_ROUTING in ai.ts). */
  AI_MODEL_CLASSIFY?: string;
  AI_MODEL_TRANSLATE?: string;
  AI_MODEL_SUMMARY?: string;
  AI_MODEL_BRIEFING?: string;
  AI_MODEL_INSIGHTS?: string;
  AI_MODEL_AMEC?: string;
  AI_MODEL_CHAT?: string;
  /** Alert email delivery (Resend-compatible HTTP API). Optional: email stays off when unset. */
  EMAIL_API_KEY?: string;
  EMAIL_FROM?: string;
  /** Public app URL used in email links. Defaults to the production Worker URL. */
  APP_URL?: string;
  /** Telegram bot for alert delivery. Optional: Telegram stays off when unset. */
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_BOT_USERNAME?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  /** Malaysia Time hour (0-23) for the daily briefing email. Default 8. */
  BRIEFING_HOUR_MYT?: string;
  /** Tor-to-HTTP gateway domain for reading .onion links (tor2web style). Default tor2web.to. */
  ONION_GATEWAY?: string;

  /** Remote scraper Worker. Optional: when wired via wrangler [[services]], the scrape route calls it first. */
  SCRAPER?: Fetcher | { fetch?(url: string | Request, init?: RequestInit): Promise<Response> };
  /** Secret key for the remote scraper Worker. Stored with wrangler secret put SCRAPER_KEY. */
  SCRAPER_KEY?: string;
  /** Optional override for the remote scraper endpoint path, e.g. "/scrape". Default "/scrape". */
  SCRAPER_URL?: string;
}


export type Role = 'viewer' | 'analyst' | 'manager' | 'owner';
export const ROLE_RANK: Record<Role, number> = { viewer: 0, analyst: 1, manager: 2, owner: 3 };

export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

export interface Vars {
  user: AuthUser;
  wsId: string;
  role: Role;
}

export type AppEnv = { Bindings: Env; Variables: Vars };
