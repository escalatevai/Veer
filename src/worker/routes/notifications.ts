import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { requireAuth } from '../auth';
import { audit, auditStmt, nowIso, randomToken, sha256Hex } from '../db';
import { body } from '../util';
import { appUrl, emailConfigured, sendEmail, sendTelegram, telegramConfigured } from '../notify';

export const notifications = new Hono<AppEnv>();
notifications.use('*', requireAuth);

const actor = (c: { get: (k: 'user') => { id: string; name: string } }) => ({ id: c.get('user').id, name: c.get('user').name });

interface PrefRow {
  id: string; email: string; name: string;
  notify_email: number; notify_telegram: number; briefing_email: number;
  telegram_chat_id: string | null; telegram_link_expires_at: string | null;
}

async function loadPrefs(db: D1Database, userId: string): Promise<PrefRow | null> {
  return db.prepare(
    `SELECT id, email, name, notify_email, notify_telegram, briefing_email, telegram_chat_id, telegram_link_expires_at
     FROM users WHERE id = ?`,
  ).bind(userId).first<PrefRow>();
}

function view(p: PrefRow) {
  return {
    notify_email: !!p.notify_email,
    notify_telegram: !!p.notify_telegram,
    briefing_email: !!p.briefing_email,
    telegram_chat_id: p.telegram_chat_id,
    telegram_linked: !!p.telegram_chat_id,
    link_expires_at: p.telegram_link_expires_at,
  };
}

notifications.get('/', async (c) => {
  const u = c.get('user');
  const p = await loadPrefs(c.env.DB, u.id);
  if (!p) throw new HTTPException(404, { message: 'User not found' });
  return c.json({
    preferences: view(p),
    email: u.email,
    config: {
      email_configured: emailConfigured(c.env),
      telegram_configured: telegramConfigured(c.env),
      telegram_bot_username: c.env.TELEGRAM_BOT_USERNAME ?? null,
      briefing_hour_myt: Math.min(23, Math.max(0, Number(c.env.BRIEFING_HOUR_MYT ?? 8) || 8)),
      app_url: appUrl(c.env),
    },
  });
});

notifications.patch('/', async (c) => {
  const u = c.get('user');
  const b = await body(c, z.object({
    notify_email: z.boolean().optional(),
    notify_telegram: z.boolean().optional(),
    briefing_email: z.boolean().optional(),
    telegram_chat_id: z.string().trim().regex(/^-?\d{1,20}$/, 'Telegram chat ID must be digits').nullable().optional(),
  }));
  const cur = await loadPrefs(c.env.DB, u.id);
  if (!cur) throw new HTTPException(404, { message: 'User not found' });
  const chatId = b.telegram_chat_id === undefined ? cur.telegram_chat_id : b.telegram_chat_id;
  const notifyTg = b.notify_telegram === undefined ? !!cur.notify_telegram : b.notify_telegram;
  if (notifyTg && !chatId) throw new HTTPException(400, { message: 'Connect Telegram first, or paste your chat ID' });

  const sets: string[] = [];
  const vals: unknown[] = [];
  if (b.notify_email !== undefined) { sets.push('notify_email = ?'); vals.push(b.notify_email ? 1 : 0); }
  if (b.notify_telegram !== undefined) { sets.push('notify_telegram = ?'); vals.push(b.notify_telegram ? 1 : 0); }
  if (b.briefing_email !== undefined) { sets.push('briefing_email = ?'); vals.push(b.briefing_email ? 1 : 0); }
  if (b.telegram_chat_id !== undefined) { sets.push('telegram_chat_id = ?'); vals.push(b.telegram_chat_id); }
  if (!sets.length) return c.json({ ok: true, preferences: view(cur) });
  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).bind(...vals, u.id),
    auditStmt(c.env.DB, c.get('wsId'), actor(c), 'notifications.updated', 'user', u.id, {
      notify_email: b.notify_email, notify_telegram: b.notify_telegram, briefing_email: b.briefing_email,
      telegram_chat_id_changed: b.telegram_chat_id !== undefined,
    }),
  ]);
  const next = await loadPrefs(c.env.DB, u.id);
  return c.json({ ok: true, preferences: next ? view(next) : null });
});

notifications.post('/test', async (c) => {
  const u = c.get('user');
  const b = await body(c, z.object({ channel: z.enum(['email', 'telegram']) }));
  const p = await loadPrefs(c.env.DB, u.id);
  if (!p) throw new HTTPException(404, { message: 'User not found' });
  if (b.channel === 'email') {
    if (!emailConfigured(c.env)) throw new HTTPException(400, { message: 'Email delivery is not set up on this server yet. Ask the operator to set EMAIL_API_KEY and EMAIL_FROM.' });
    const r = await sendEmail(
      c.env, p.email, 'Veer test email',
      'This is a test email from Veer. New alerts will arrive at this address when you turn on “Email me new alerts”.',
      '<p>This is a test email from Veer. New alerts will arrive here when you turn on <strong>Email me new alerts</strong>.</p>',
    );
    if (!r.ok) throw new HTTPException(502, { message: `Test email failed: ${r.error}` });
    return c.json({ ok: true });
  }
  if (!telegramConfigured(c.env)) throw new HTTPException(400, { message: 'Telegram delivery is not set up on this server yet. Ask the operator to set TELEGRAM_BOT_TOKEN.' });
  if (!p.telegram_chat_id) throw new HTTPException(400, { message: 'Connect Telegram first' });
  const r = await sendTelegram(c.env, p.telegram_chat_id, '✅ Veer test message. New alerts will arrive here when you turn on Telegram alerts.');
  if (!r.ok) throw new HTTPException(502, { message: `Test message failed: ${r.error}` });
  return c.json({ ok: true });
});

// One-time code the user sends to the bot as "/start CODE". Only the hash is stored.
notifications.post('/telegram/link', async (c) => {
  const u = c.get('user');
  if (!telegramConfigured(c.env)) throw new HTTPException(400, { message: 'Telegram delivery is not set up on this server yet. Ask the operator to set TELEGRAM_BOT_TOKEN.' });
  const code = randomToken(5).toUpperCase(); // 10 hex chars
  const expires = new Date(Date.now() + 15 * 60_000).toISOString();
  await c.env.DB.prepare('UPDATE users SET telegram_link_code = ?, telegram_link_expires_at = ? WHERE id = ?')
    .bind(await sha256Hex(code), expires, u.id).run();
  let username = c.env.TELEGRAM_BOT_USERNAME ?? null;
  if (!username) {
    try {
      const r = await fetch(`https://api.telegram.org/bot${c.env.TELEGRAM_BOT_TOKEN}/getMe`, { signal: AbortSignal.timeout(5000) });
      const j = await r.json().catch(() => null) as { ok?: boolean; result?: { username?: string } } | null;
      if (j?.ok && j.result?.username) username = j.result.username;
    } catch { /* ignore */ }
  }
  return c.json({
    code,
    expires_at: expires,
    bot_username: username,
    deep_link: username ? `https://t.me/${username}?start=${code}` : null,
    instructions: username
      ? `Open Telegram, tap the link or message @${username} with /start ${code}.`
      : `Send /start ${code} to your Veer Telegram bot.`,
  });
});

notifications.post('/telegram/unlink', async (c) => {
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE users SET telegram_chat_id = NULL, notify_telegram = 0, telegram_link_code = NULL, telegram_link_expires_at = NULL WHERE id = ?').bind(c.get('user').id),
    auditStmt(c.env.DB, c.get('wsId'), actor(c), 'telegram.unlinked', 'user', c.get('user').id),
  ]);
  return c.json({ ok: true });
});

// ───────────── Telegram webhook (no session; secret header checked when configured) ─────────────
export const telegramWebhook = new Hono<AppEnv>();
telegramWebhook.post('/webhook', async (c) => {
  const secret = c.env.TELEGRAM_WEBHOOK_SECRET;
  if (secret && c.req.header('x-telegram-bot-api-secret-token') !== secret) {
    return c.json({ error: 'Bad secret' }, 403);
  }
  if (!telegramConfigured(c.env)) return c.json({ ok: true });
  let update: { message?: { text?: string; chat?: { id?: number | string } } } | null = null;
  try { update = await c.req.json(); } catch { return c.json({ ok: true }); }
  const msg = update?.message;
  const chatId = msg?.chat?.id != null ? String(msg.chat.id) : null;
  const text = (msg?.text ?? '').trim();
  const m = /^(?:\/start|\/link)(?:@\w+)?\s+([A-Fa-f0-9]{8,32})\b/.exec(text);
  if (!chatId || !m) {
    if (chatId && /^\/start/.test(text)) {
      await sendTelegram(c.env, chatId, 'To connect Veer alerts, open Veer → Setup → Notifications, tap “Connect Telegram”, then use the link it gives you.');
    }
    return c.json({ ok: true });
  }
  const hash = await sha256Hex(m[1].toUpperCase());
  const user = await c.env.DB.prepare(
    'SELECT id, telegram_link_expires_at FROM users WHERE telegram_link_code = ? AND telegram_link_expires_at > ?',
  ).bind(hash, nowIso()).first<{ id: string; telegram_link_expires_at: string }>();
  if (!user) {
    await sendTelegram(c.env, chatId, 'That code is not valid or has expired. Open Veer → Setup → Notifications to get a new link.');
    return c.json({ ok: true });
  }
  await c.env.DB.prepare(
    'UPDATE users SET telegram_chat_id = ?, notify_telegram = 1, telegram_link_code = NULL, telegram_link_expires_at = NULL WHERE id = ?',
  ).bind(chatId, user.id).run();
  const member = await c.env.DB.prepare('SELECT workspace_id FROM memberships WHERE user_id = ? ORDER BY created_at LIMIT 1').bind(user.id).first<{ workspace_id: string }>();
  if (member) await audit(c.env.DB, member.workspace_id, { id: user.id, name: 'telegram' }, 'telegram.linked', 'user', user.id, {});
  await sendTelegram(c.env, chatId, '✅ Telegram is connected to Veer. New alerts will arrive here.');
  return c.json({ ok: true });
});
