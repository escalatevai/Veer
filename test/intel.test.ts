import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDb } from './d1shim.ts';
import { insertArticle, loadCandidates } from '../src/worker/ingest.ts';
import { computeEmerging } from '../src/worker/intel.ts';
import { riskAction, scoreStory } from '../src/shared/intel.ts';
import { uid } from '../src/worker/db.ts';

test('scoreStory: fast, wide, negative story scores high and critical', () => {
  const s = scoreStory({ articles24: 12, articlesPrev24: 2, articles3h: 6, outlets24: 8, languages24: 3, negative: 4, tagged: 5, ageHours: 5 });
  assert.ok(s.momentum >= 60);
  assert.equal(s.velocity, 6);
  assert.equal(s.risk, 'critical');
  assert.equal(s.phase, 'emerging');
  assert.ok(s.why.some((w) => w.includes('outlets')));
  assert.match(riskAction('critical'), /Brief/);
});

test('scoreStory tuning: new thin story has neutral velocity and no risk without tags', () => {
  // Tuned against real-feed false positives: 2 fresh articles used to score velocity 2x,
  // momentum 36, tying with real multi-outlet stories. Now velocity is neutral (no baseline),
  // momentum is capped at 25, and risk stays low with no analyst tags.
  const s = scoreStory({ articles24: 2, articlesPrev24: 0, articles3h: 2, outlets24: 2, languages24: 1, negative: 0, tagged: 0, ageHours: 2 });
  assert.equal(s.velocity, 1);
  assert.ok(s.momentum <= 25);
  assert.equal(s.risk, 'low');
  assert.equal(s.phase, 'peak');
  assert.ok(s.why.every((w) => !w.includes('vs prior')));
});

test('scoreStory tuning: velocity uses a real baseline when one exists', () => {
  const s = scoreStory({ articles24: 8, articlesPrev24: 2, articles3h: 4, outlets24: 4, languages24: 2, negative: 0, tagged: 0, ageHours: 30 });
  assert.equal(s.velocity, 4);
  assert.ok(s.momentum > 25);
  assert.equal(s.risk, 'low'); // no tags: volume alone cannot raise risk
});

test('scoreStory: quiet single-outlet story stays low', () => {
  const s = scoreStory({ articles24: 1, articlesPrev24: 1, articles3h: 0, outlets24: 1, languages24: 1, negative: 0, tagged: 0, ageHours: 30 });
  assert.equal(s.risk, 'low');
  assert.equal(s.phase, 'cooling');
  assert.ok(s.momentum < 30);
});

test('computeEmerging ranks a spreading story first, with timeline and outlets', async () => {
  const db = makeDb();
  const ws = uid();
  await db.prepare('INSERT INTO workspaces (id,name,created_at) VALUES (?,?,?)').bind(ws, 'T', new Date().toISOString()).run();
  const now = new Date();
  const hot = 'Acme faces nationwide outage complaints';
  const cands = await loadCandidates(db, ws);
  const add = (title: string, outlet: string, url: string, hoursAgo: number, extra: Record<string, unknown> = {}) =>
    insertArticle(db, ws, { outletName: outlet, kind: 'online', origin: 'manual', title, url, ...extra } as never, cands)
      .then((r) => db.prepare('UPDATE articles SET ts = ? WHERE id = ?').bind(new Date(now.getTime() - hoursAgo * 3600_000).toISOString(), r.id).run());
  // Hot story: 4 outlets, 2 languages worth of separate groups stay separate, so use same-title copies.
  await add(hot, 'The Star', 'https://s/h1', 20);
  await add(hot, 'NST', 'https://s/h2', 10);
  await add(hot, 'Malay Mail', 'https://s/h3', 2);
  await add(hot, 'The Vibes', 'https://s/h4', 1);
  await add('Quiet town festival draws small crowd', 'The Star', 'https://s/q1', 5);
  // Tag hot story negative via direct update on latest copy.
  await db.prepare(`UPDATE articles SET sentiment='negative' WHERE workspace_id=? AND title=?`).bind(ws, hot).run();

  const out = await computeEmerging(db, ws, now, 10);
  assert.ok(out.emerging.length >= 1); // thin 1-article story is filtered out by the momentum threshold
  assert.equal(out.emerging[0].title, hot);
  assert.ok(out.emerging[0].article_id);
  assert.equal(out.emerging[0].outlets_24h, 4);
  assert.equal(out.emerging[0].articles_24h, 4);
  assert.equal(out.emerging[0].timeline_6h.length, 4);
  assert.equal(out.emerging[0].timeline_6h.reduce((a, b) => a + b.articles, 0), 4);
  assert.match(out.note, /captured articles only/);
});
