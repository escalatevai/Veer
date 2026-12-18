import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDb } from './d1shim.ts';
import { uid } from '../src/worker/db.ts';
import { insertArticle, loadCandidates } from '../src/worker/ingest.ts';
import { screenChildSafety, scanChildSafety } from '../src/worker/safety.ts';
import { aiConfig } from '../src/worker/ai.ts';
import { buildFilter, searchStories } from '../src/worker/search.ts';

test('screenChildSafety flags child exploitation terms in English, Malay and Chinese', () => {
  const en = screenChildSafety('Police arrest man over child sexual abuse material');
  assert.equal(en.flagged, true);
  assert.equal(en.category, 'csae');
  const bm = screenChildSafety('Lelaki ditahan kerana simpan pornografi kanak-kanak');
  assert.equal(bm.flagged, true);
  assert.equal(bm.category, 'csae');
  const zh = screenChildSafety('警方逮捕涉嫌儿童色情的男子');
  assert.equal(zh.flagged, true);
  const en2 = screenChildSafety('Online grooming of minors: what parents should know');
  assert.equal(en2.flagged, true);
});

test('screenChildSafety does not flag ordinary child or worker stories', () => {
  for (const t of [
    'Report finds child labour standards failing in farms',
    'State allocates RM5 million for child education',
    'Anak bawah umur maut dalam kemalangan jalan raya',
    'New rules on child online safety take effect',
    'Workers protest over exploitation at factory',
  ]) {
    assert.equal(screenChildSafety(t).flagged, false, t);
  }
});

test('scanChildSafety flags keyword and AI hits, clears excerpts, hides items and raises critical alerts', async () => {
  const db = makeDb();
  const ws = uid();
  await db.prepare('INSERT INTO workspaces (id,name,created_at) VALUES (?,?,?)').bind(ws, 'Acme', new Date().toISOString()).run();
  const c = await loadCandidates(db, ws);
  const kw = await insertArticle(db, ws, {
    outletName: 'The Star', kind: 'online', origin: 'manual', url: 'https://example.my/kw',
    title: 'Man charged over child pornography images', snippet: 'Police say the images were sold online.',
  }, c);
  const safe = await insertArticle(db, ws, {
    outletName: 'The Star', kind: 'online', origin: 'manual', url: 'https://example.my/safe',
    title: 'State opens new child health clinic', snippet: 'Free check-ups for young children.',
  }, c);
  const aiOnly = await insertArticle(db, ws, {
    outletName: 'Onion site', kind: 'social', origin: 'manual', url: 'http://example.onion/ai',
    title: 'Quiet room leak claims about minors', snippet: 'A poster shares a quiet room story.',
  }, c);
  assert.equal(kw.status, 'inserted');
  assert.equal(safe.status, 'inserted');
  assert.equal(aiOnly.status, 'inserted');

  const cfg = aiConfig({});
  // Fake model: only the "quiet room" item is high risk; the keyword item is also high risk.
  cfg.chat = async (_feature, _system, user) => {
    const items = JSON.parse(user) as { id: string; text: string }[];
    return JSON.stringify(items.map((i) => {
      const high = i.id === aiOnly.id || i.id === kw.id;
      return {
        id: i.id,
        category: high ? (i.id === aiOnly.id ? 'child_exploitation' : 'csae') : 'none',
        risk: high ? 'high' : 'none',
        confidence: high ? 0.9 : 0.95,
        reason: high ? 'Exploitation of a minor is described.' : 'No child exploitation.',
      };
    }));
  };

  const notices: string[] = [];
  const r = await scanChildSafety(db, undefined, cfg, ws, {
    notify: async (_ws, alert) => { notices.push(alert.title); },
  });
  assert.equal(r.scanned, 3);
  assert.equal(r.flagged, 2);
  assert.equal(r.alerts, 2);
  assert.equal(r.ai_used, true);
  assert.equal(notices.length, 2);

  const flagged1 = await db.prepare('SELECT safety_flag, safety_flag_reason, snippet, search_text FROM articles WHERE id = ?').bind(kw.id).first<any>();
  assert.equal(flagged1.safety_flag, 'csae');
  assert.equal(flagged1.snippet, null);
  assert.equal(flagged1.search_text.includes('sold online'), false);
  const flagged2 = await db.prepare('SELECT safety_flag FROM articles WHERE id = ?').bind(aiOnly.id).first<any>();
  assert.equal(flagged2.safety_flag, 'child_exploitation');
  const safeRow = await db.prepare('SELECT safety_flag, safety_reviewed_at FROM articles WHERE id = ?').bind(safe.id).first<any>();
  assert.equal(safeRow.safety_flag, null);
  assert.ok(safeRow.safety_reviewed_at);

  const { results: alerts } = await db.prepare('SELECT * FROM alerts WHERE workspace_id = ? ORDER BY triggered_at').bind(ws).all<any>();
  assert.equal(alerts.length, 2);
  assert.equal(alerts[0].severity, 'critical');
  assert.equal(alerts[0].rule_name, 'Child safety screen');
  const detail = JSON.parse(alerts[0].detail);
  assert.ok(detail.article_id);
  assert.ok(detail.outlet);
  assert.match(detail.reason, /Do not copy, download or share/);

  // Flagged items stay out of normal coverage search; the safe item stays visible.
  const b = await buildFilter(db, ws, {});
  assert.ok(b.where.includes('a.safety_flag IS NULL'));
  const all = await searchStories(db, ws, {}, { limit: 10, offset: 0 }, false);
  assert.equal(all.total, 1);
  assert.equal(all.rows[0].id, safe.id);

  // A second run does not rescan or duplicate alerts.
  const r2 = await scanChildSafety(db, undefined, cfg, ws, { notify: async () => { notices.push('again'); } });
  assert.equal(r2.scanned, 0);
  assert.equal(r2.alerts, 0);
  const { results: after } = await db.prepare('SELECT id FROM alerts WHERE workspace_id = ?').bind(ws).all();
  assert.equal(after.length, 2);
});
