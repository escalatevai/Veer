import type { Env } from './env';
import { audit, nowIso, SYSTEM } from './db';
import { computeBriefing } from './routes/briefing';

export interface AlertNotice {
  id: string;
  title: string;
  severity: string;
  rule_name?: string;
  triggered_at?: string;
  detail?: Record<string, unknown>;
}

/** Called by the alert evaluator after a new alert is stored. Never throws to the caller. */
export type NotifyAlert = (wsId: string, alert: AlertNotice) => Promise<void>;

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export const appUrl = (env: Pick<Env, 'APP_URL'>): string =>
  (env.APP_URL || 'https://veer.khaliffhaned.workers.dev').replace(/\/+$/, '');

export const emailConfigured = (env: Pick<Env, 'EMAIL_API_KEY' | 'EMAIL_FROM'>): boolean =>
  !!(env.EMAIL_API_KEY && env.EMAIL_FROM);

export const telegramConfigured = (env: Pick<Env, 'TELEGRAM_BOT_TOKEN'>): boolean =>
  !!(env.TELEGRAM_BOT_TOKEN);

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));
}

// ───────────── Channels ─────────────

export interface SendResult { ok: boolean; error?: string }

/** Sends one plain-text + HTML email through a Resend-compatible HTTP API. */
export async function sendEmail(
  env: Pick<Env, 'EMAIL_API_KEY' | 'EMAIL_FROM'>,
  to: string,
  subject: string,
  text: string,
  html: string,
  fetchImpl: FetchLike = fetch,
): Promise<SendResult> {
  if (!emailConfigured(env)) return { ok: false, error: 'email not configured' };
  try {
    const r = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.EMAIL_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], subject, text, html }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) {
      const body = await r.text().catch(() => '');
      return { ok: false, error: `HTTP ${r.status}${body ? `: ${body.slice(0, 160)}` : ''}` };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String((e as Error)?.message ?? e).slice(0, 160) };
  }
}

/** Sends one Telegram message. Plain text only, so no escaping problems with BM/中文. */
export async function sendTelegram(
  env: Pick<Env, 'TELEGRAM_BOT_TOKEN'>,
  chatId: string,
  text: string,
  fetchImpl: FetchLike = fetch,
): Promise<SendResult> {
  if (!telegramConfigured(env)) return { ok: false, error: 'telegram not configured' };
  try {
    const r = await fetchImpl(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 4000), disable_web_page_preview: true }),
      signal: AbortSignal.timeout(8000),
    });
    const j = await r.json().catch(() => null) as { ok?: boolean; description?: string } | null;
    if (!r.ok || !j?.ok) return { ok: false, error: j?.description ? String(j.description).slice(0, 160) : `HTTP ${r.status}` };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String((e as Error)?.message ?? e).slice(0, 160) };
  }
}

// ───────────── Alert delivery ─────────────

interface RecipientRow {
  id: string; name: string; email: string;
  notify_email: number; notify_telegram: number; telegram_chat_id: string | null;
}

export function alertEmail(wsName: string, alert: AlertNotice, url: string): { subject: string; text: string; html: string } {
  const subject = `[Veer ${alert.severity}] ${alert.title}`.slice(0, 180);
  const lines = [
    `${alert.severity.toUpperCase()} alert in ${wsName}`,
    '',
    alert.title,
    alert.rule_name ? `Rule: ${alert.rule_name}` : '',
    'Open Veer to acknowledge, resolve or create a task: ' + url,
    '',
    'You chose to get new alerts by email. Change this in Setup → Notifications.',
  ].filter((l) => l !== '');
  const html = `<div style="font-family:system-ui,Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.55;color:#111827">
  <p style="margin:0 0 6px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#6b7280">Veer alert · ${escapeHtml(wsName)}</p>
  <p style="margin:0 0 10px"><strong style="color:#b91c1c">${escapeHtml(alert.severity.toUpperCase())}</strong> · ${escapeHtml(alert.title)}</p>
  ${alert.rule_name ? `<p style="margin:0 0 10px;color:#6b7280">Rule: ${escapeHtml(alert.rule_name)}</p>` : ''}
  <p style="margin:16px 0"><a href="${escapeHtml(url)}" style="display:inline-block;background:#0f766e;color:#fff;text-decoration:none;padding:9px 14px;border-radius:8px">Open alerts in Veer</a></p>
  <p style="margin:0;font-size:12px;color:#6b7280">You chose to get new alerts by email. Change this in Setup → Notifications.</p>
</div>`;
  return { subject, text: lines.join('\n'), html };
}

export function alertTelegramText(env: Pick<Env, 'APP_URL'>, wsName: string, alert: AlertNotice): string {
  return [
    `🚨 Veer ${alert.severity.toUpperCase()} alert · ${wsName}`,
    alert.title,
    alert.rule_name ? `Rule: ${alert.rule_name}` : '',
    `Open: ${appUrl(env)}/alerts`,
  ].filter(Boolean).join('\n');
}

/**
 * Delivers a new alert to every workspace member who chose email and/or Telegram.
 * Each user's own preference decides the channel. One failed send never blocks another.
 */
export async function notifyAlert(
  env: Env,
  db: D1Database,
  wsId: string,
  alert: AlertNotice,
  fetchImpl: FetchLike = fetch,
): Promise<{ email_sent: number; email_failed: number; telegram_sent: number; telegram_failed: number }> {
  const out = { email_sent: 0, email_failed: 0, telegram_sent: 0, telegram_failed: 0 };
  const ws = await db.prepare('SELECT name FROM workspaces WHERE id = ?').bind(wsId).first<{ name: string }>();
  const wsName = ws?.name ?? 'Veer';
  const { results } = await db.prepare(
    `SELECT u.id, u.name, u.email, u.notify_email, u.notify_telegram, u.telegram_chat_id
     FROM memberships m JOIN users u ON u.id = m.user_id
     WHERE m.workspace_id = ? AND (u.notify_email = 1 OR (u.notify_telegram = 1 AND u.telegram_chat_id IS NOT NULL))`,
  ).bind(wsId).all<RecipientRow>();
  const canEmail = emailConfigured(env);
  const canTelegram = telegramConfigured(env);
  const url = `${appUrl(env)}/alerts`;

  for (const u of results.slice(0, 100)) {
    if (u.notify_email && canEmail) {
      const m = alertEmail(wsName, alert, url);
      const r = await sendEmail(env, u.email, m.subject, m.text, m.html, fetchImpl);
      if (r.ok) out.email_sent++; else { out.email_failed++; console.warn('alert email failed', u.id, r.error); }
    }
    if (u.notify_telegram && u.telegram_chat_id && canTelegram) {
      const r = await sendTelegram(env, u.telegram_chat_id, alertTelegramText(env, wsName, alert), fetchImpl);
      if (r.ok) out.telegram_sent++; else { out.telegram_failed++; console.warn('alert telegram failed', u.id, r.error); }
    }
  }
  if (out.email_sent + out.email_failed + out.telegram_sent + out.telegram_failed > 0) {
    await audit(db, wsId, SYSTEM, 'alert.notified', 'alert', alert.id, { ...out });
  }
  return out;
}

// ───────────── Daily briefing email ─────────────

export function briefingMessages(env: Pick<Env, 'APP_URL'>, wsName: string, b: Awaited<ReturnType<typeof computeBriefing>>): { subject: string; text: string; html: string } {
  const day = new Date(b.generated_at).toLocaleDateString('en-MY', { timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', year: 'numeric' });
  const subject = `Veer daily briefing · ${wsName} · ${day}`;
  const url = `${appUrl(env)}/briefing`;
  const langName = (l: string) => (l === 'ms' ? 'Bahasa Malaysia' : l === 'en' ? 'English' : l === 'zh' ? '中文' : l === 'ta' ? 'தமிழ்' : l);
  const t = b.totals;
  const p = b.previous;
  const textLines = [
    `Veer daily briefing — ${wsName} — ${day}`,
    'Last 24 hours (Malaysia Time)',
    '',
    `Coverage: ${t.stories} stories, ${t.articles} articles, ${t.outlets} outlets. Previous 24h: ${p.stories} stories, ${p.articles} articles.`,
    b.by_language.length ? `Languages: ${b.by_language.map((x) => `${langName(x.language)} ${x.stories}`).join(', ')}` : '',
    b.by_kind.length ? `Channels: ${b.by_kind.map((x) => `${x.kind} ${x.stories}`).join(', ')}` : '',
    b.top_outlets.length ? `Most active outlets: ${b.top_outlets.slice(0, 5).map((x) => `${x.outlet} (${x.articles})`).join(', ')}` : '',
    '',
    b.top_stories.length ? 'Top stories:' : 'No captured stories in the last 24 hours.',
    ...b.top_stories.slice(0, 5).map((s, i) => `${i + 1}. ${s.title} — ${s.first_outlet} (${s.outlets} ${s.outlets === 1 ? 'outlet' : 'outlets'}, ${s.articles} ${s.articles === 1 ? 'article' : 'articles'})`),
    '',
    `Open alerts: ${b.alerts.open}${b.alerts.critical ? ` (${b.alerts.critical} critical)` : ''}.`,
    ...b.alerts.recent.slice(0, 3).map((a) => `• ${a.severity}: ${a.title}`),
    '',
    `Capture: ${b.capture.feeds_enabled} live sources${b.capture.feeds_failing ? `, ${b.capture.feeds_failing} failing` : ''}.`,
    `Open the briefing: ${url}`,
    '',
    'You chose to get this daily briefing by email. Change this in Setup → Notifications.',
  ];
  const text = textLines.filter((l, i, arr) => l !== '' || (i > 0 && arr[i - 1] !== '')).join('\n');
  const html = `<div style="font-family:system-ui,Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.55;color:#111827">
  <p style="margin:0 0 4px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#6b7280">Veer daily briefing · ${escapeHtml(wsName)}</p>
  <h2 style="margin:0 0 12px;font-size:18px">${escapeHtml(day)} · last 24 hours</h2>
  <p style="margin:0 0 6px"><strong>${t.stories}</strong> stories · <strong>${t.articles}</strong> articles · <strong>${t.outlets}</strong> outlets</p>
  <p style="margin:0 0 12px;color:#6b7280">Previous 24 hours: ${p.stories} stories · ${p.articles} articles</p>
  ${b.by_language.length ? `<p style="margin:0 0 6px">By language: ${b.by_language.map((x) => `${escapeHtml(langName(x.language))} ${x.stories}`).join(' · ')}</p>` : ''}
  <p style="margin:0 0 12px">Open alerts: <strong>${b.alerts.open}</strong>${b.alerts.critical ? ` (${b.alerts.critical} critical)` : ''}</p>
  ${b.top_stories.length ? `<h3 style="margin:16px 0 6px;font-size:14px">Top stories</h3><ol style="margin:0;padding-left:18px">${b.top_stories.slice(0, 5).map((s) => `<li style="margin-bottom:6px">${escapeHtml(s.title)} <span style="color:#6b7280">— ${escapeHtml(s.first_outlet)} (${s.outlets} outlets, ${s.articles} articles)</span></li>`).join('')}</ol>` : '<p style="margin:0 0 12px;color:#6b7280">No captured stories in the last 24 hours.</p>'}
  <p style="margin:16px 0"><a href="${escapeHtml(url)}" style="display:inline-block;background:#0f766e;color:#fff;text-decoration:none;padding:9px 14px;border-radius:8px">Open the briefing in Veer</a></p>
  <p style="margin:0;font-size:12px;color:#6b7280">Capture: ${b.capture.feeds_enabled} live sources${b.capture.feeds_failing ? `, ${b.capture.feeds_failing} failing` : ''}. You chose to get this daily briefing by email. Change this in Setup → Notifications.</p>
</div>`;
  return { subject, text, html };
}

/** Sends the daily briefing email once per Malaysia Time day to users who opted in, after the configured hour. */
export async function sendDailyBriefings(
  env: Env,
  db: D1Database,
  now = new Date(),
  fetchImpl: FetchLike = fetch,
): Promise<{ sent: number; failed: number; skipped?: string }> {
  if (!emailConfigured(env)) return { sent: 0, failed: 0, skipped: 'email not configured' };
  const myt = new Date(now.getTime() + 8 * 3600_000);
  const today = myt.toISOString().slice(0, 10);
  const hour = myt.getUTCHours();
  const targetHour = Math.min(23, Math.max(0, Number(env.BRIEFING_HOUR_MYT ?? 8) || 8));
  if (hour < targetHour) return { sent: 0, failed: 0, skipped: 'before briefing hour' };

  const { results: rows } = await db.prepare(
    `SELECT m.workspace_id, u.id, u.email, u.name FROM memberships m JOIN users u ON u.id = m.user_id
     WHERE u.briefing_email = 1 AND (u.briefing_last_sent_on IS NULL OR u.briefing_last_sent_on != ?)
       AND u.email NOT LIKE '%@api.invalid'`,
  ).bind(today).all<{ workspace_id: string; id: string; email: string; name: string }>();
  if (!rows.length) return { sent: 0, failed: 0 };

  const byWs = new Map<string, { id: string; email: string; name: string }[]>();
  for (const r of rows) {
    const arr = byWs.get(r.workspace_id) ?? [];
    arr.push({ id: r.id, email: r.email, name: r.name });
    byWs.set(r.workspace_id, arr);
  }
  let sent = 0, failed = 0;
  for (const [wsId, users] of byWs) {
    try {
      const ws = await db.prepare('SELECT name FROM workspaces WHERE id = ?').bind(wsId).first<{ name: string }>();
      const b = await computeBriefing(db, wsId, now);
      const msg = briefingMessages(env, ws?.name ?? 'Veer', b);
      for (const u of users.slice(0, 200)) {
        const r = await sendEmail(env, u.email, msg.subject, msg.text, msg.html, fetchImpl);
        if (r.ok) sent++; else { failed++; console.warn('briefing email failed', u.id, r.error); }
        // Mark the day as attempted for this user so a broken address cannot retry every 5 minutes.
        await db.prepare('UPDATE users SET briefing_last_sent_on = ? WHERE id = ?').bind(today, u.id).run();
        await audit(db, wsId, SYSTEM, r.ok ? 'briefing.emailed' : 'briefing.email_failed', 'user', u.id, r.ok ? { date: today } : { date: today, error: r.error });
      }
    } catch (e) {
      console.error('briefing failed', wsId, e);
    }
  }
  return { sent, failed };
}
