import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDb } from './d1shim.ts';
import { uid } from '../src/worker/db.ts';
import { insertArticle, loadCandidates } from '../src/worker/ingest.ts';
import { evaluateAlerts } from '../src/worker/alerts.ts';
import { notifyAlert, sendDailyBriefings, type FetchLike } from '../src/worker/notify.ts';
import type { Env } from '../src/worker/env.ts';

function fakeFetch(calls: { url: string; body: any }[]): FetchLike {
  return async (url, init) => {
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ url, body });
    if (url.includes('api.resend.com')) return new Response(JSON.stringify({ id: 'email_1' }), { status: 200 });
    if (url.includes('api.telegram.org')) return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
    return new Response('{}', { status: 200 });
  };
}

async function setup() {
  const db = makeDb();
  const ws = uid();
  const owner = uid();
  const mate = uid();
  const now = new Date().toISOString();
  await db.prepare('INSERT INTO workspaces (id,name,created_at) VALUES (?,?,?)').bind(ws, 'Acme', now).run();
  for (const [id, email, name, notifyEmail, notifyTg, chat, brief] of [
    [owner, 'owner@x.my', 'Owner', 1, 0, null, 1],
    [mate, 'mate@x.my', 'Mate', 0, 1, '12345', 0],
  ] as const) {
    await db.prepare('INSERT INTO users (id,email,name,password_hash,created_at,notify_email,notify_telegram,telegram_chat_id,briefing_email) VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(id, email, name, 'x', now, notifyEmail, notifyTg, chat, brief).run();
    await db.prepare('INSERT INTO memberships (workspace_id,user_id,role,created_at) VALUES (?,?,?,?)').bind(ws, id, 'analyst', now).run();
  }
  return { db, ws, owner, mate };
}

test('notifyAlert sends email to email-only members and Telegram to Telegram-only members', async () => {
  const { db, ws, owner } = await setup();
  const env = {
    DB: db, EMAIL_API_KEY: 're_test', EMAIL_FROM: 'Veer <alerts@veeer.my>', TELEGRAM_BOT_TOKEN: '123:abc', APP_URL: 'https://veer.example',
  } as unknown as Env;
  const calls: { url: string; body: any }[] = [];
  const out = await notifyAlert(env, db, ws, {
    id: 'alert1', title: 'Priority topic: Acme recall', severity: 'high', rule_name: 'Recall watch',
    triggered_at: new Date().toISOString(), detail: {},
  }, fakeFetch(calls));

  assert.equal(out.email_sent, 1);
  assert.equal(out.telegram_sent, 1);
  assert.equal(calls.length, 2);
  const email = calls.find((c) => c.url.includes('api.resend.com'))!;
  assert.deepEqual(email.body.to, ['owner@x.my']);
  assert.match(email.body.subject, /Acme recall/);
  assert.match(email.body.text, /https:\/\/veer\.example\/alerts/);
  const tg = calls.find((c) => c.url.includes('api.telegram.org'))!;
  assert.equal(tg.body.chat_id, '12345');
  assert.match(tg.body.text, /HIGH alert/);

  const audit = await db.prepare(`SELECT action FROM audit_log WHERE workspace_id = ? AND action = 'alert.notified'`).bind(ws).all<{ action: string }>();
  assert.equal(audit.results.length, 1);
  assert.ok(owner);
});

test('notifyAlert reports failures without throwing, and does nothing when channels are not configured', async () => {
  const { db, ws } = await setup();
  const noConfig = { DB: db } as unknown as Env;
  const calls: { url: string; body: any }[] = [];
  let out = await notifyAlert(noConfig, db, ws, { id: 'a2', title: 'T', severity: 'low' }, fakeFetch(calls));
  assert.deepEqual(out, { email_sent: 0, email_failed: 0, telegram_sent: 0, telegram_failed: 0 });
  assert.equal(calls.length, 0);

  const env = {
    DB: db, EMAIL_API_KEY: 're_test', EMAIL_FROM: 'x@y.my', TELEGRAM_BOT_TOKEN: '123:abc', APP_URL: 'https://veer.example',
  } as unknown as Env;
  const failing: FetchLike = async () => new Response('nope', { status: 500 });
  out = await notifyAlert(env, db, ws, { id: 'a3', title: 'T', severity: 'critical' }, failing);
  assert.equal(out.email_failed, 1);
  assert.equal(out.telegram_failed, 1);
});

test('keyword alert evaluation calls the notify hook with the new alert', async () => {
  const { db, ws, owner } = await setup();
  await db.prepare(
    `INSERT INTO alert_rules (id,workspace_id,name,type,query,params,severity,enabled,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
  ).bind('r1', ws, 'Recall watch', 'keyword', 'acme', '{}', 'high', 1, owner, new Date().toISOString()).run();
  const c = await loadCandidates(db, ws);
  await insertArticle(db, ws, { outletName: 'The Star', kind: 'online', origin: 'manual', title: 'Acme recalls product in Malaysia', url: 'https://s/1' } as never, c);
  const notices: any[] = [];
  const n = await evaluateAlerts(db, ws, new Date(Date.now() + 1000), undefined, async (_ws, alert) => { notices.push(alert); });
  assert.equal(n, 1);
  assert.equal(notices.length, 1);
  assert.equal(notices[0].severity, 'high');
  assert.match(notices[0].title, /Acme/);
});

test('daily briefing email sends once per Malaysia Time day, only after the briefing hour', async () => {
  const { db, ws } = await setup();
  const env = {
    DB: db, EMAIL_API_KEY: 're_test', EMAIL_FROM: 'Veer <alerts@veeer.my>', APP_URL: 'https://veer.example', BRIEFING_HOUR_MYT: '8',
  } as unknown as Env;
  const calls: { url: string; body: any }[] = [];
  const f = fakeFetch(calls);

  // 07:55 Malaysia Time = 23:55 UTC the day before
  const early = await sendDailyBriefings(env, db, new Date('2026-12-18T23:55:00Z'), f);
  assert.equal(early.sent, 0);
  assert.match(early.skipped ?? '', /before/);

  // 08:05 Malaysia Time
  const morning = await sendDailyBriefings(env, db, new Date('2026-12-19T00:05:00Z'), f);
  assert.equal(morning.sent, 1);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].body.to, ['owner@x.my']);
  assert.match(calls[0].body.subject, /Veer daily briefing · Acme/);
  assert.match(calls[0].body.text, /No captured stories in the last 24 hours/);

  // Same day again: no second email
  const again = await sendDailyBriefings(env, db, new Date('2026-12-19T01:05:00Z'), f);
  assert.equal(again.sent, 0);
  assert.equal(calls.length, 1);

  const row = await db.prepare('SELECT briefing_last_sent_on FROM users WHERE id = ?').bind((await db.prepare('SELECT id FROM users WHERE email = ?').bind('owner@x.my').first<{ id: string }>())!.id).first<{ briefing_last_sent_on: string }>();
  assert.equal(row!.briefing_last_sent_on, '2026-12-19');
  assert.ok(ws);
});
