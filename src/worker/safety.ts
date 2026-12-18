// Child safety screen.
// Every new item is checked for signs of child sexual exploitation and abuse (CSAE/CSAM)
// or other child exploitation. Two checks run together:
//   1. A fast keyword check in English, Malay, Chinese and Tamil.
//   2. An AI classifier through Workers AI, so euphemisms and unseen wording are caught too.
// A flagged item creates a critical alert. Its excerpt is cleared and the item is hidden
// from normal coverage results, briefings and AI enrichment. We do not copy or describe
// the material; a person must review the alert and report it through the proper channel.
import { classifySafety, logUsage, modelFor, type AiBinding, type AiConfig, type SafetyLabel } from './ai';
import { audit, nowIso, SYSTEM, uid } from './db';
import { toSearchText } from '../shared/text';
import type { Publish } from './realtime';
import type { NotifyAlert } from './notify';

export type SafetyCategory = 'csae' | 'child_exploitation';

export interface SafetyScreen {
  flagged: boolean;
  category: SafetyCategory | null;
  /** Labels of the keyword groups that matched. The raw matched words are not stored. */
  signals: string[];
}

interface Pattern { label: string; re: RegExp }

// Strong terms: a hit on its own is enough to flag an item for review.
const PATTERNS: Pattern[] = [
  // English
  { label: 'en:csam', re: /\b(csam|csem|csae|child porn(ography)?|kiddie porn|child sexual abuse material|child sexual exploitation|child sex(ual)? abuse|child sex trafficking)\b/i },
  { label: 'en:minor+abuse', re: /\b(child|children|minor|minors|underage|under-age|teen|toddler|infant)\b[\s\S]{0,60}\b(porn(ography)?|sexual abuse|sexual exploitation|sexual assault|molest(ed|ing|ation)?|groom(ing|ed)|sextort(ion|ed|ing)?|sex trafficking|prostitut(ed|ion)|nude|naked)\b/i },
  { label: 'en:abuse+minor', re: /\b(porn(ography)?|sexual abuse|sexual exploitation|groom(ing|ed)|sextort(ion|ed|ing)?|molest(ed|ing|ation)?)\b[\s\S]{0,60}\b(child|children|minor|minors|underage|under-age|teen|toddler|infant)\b/i },
  // Malay
  { label: 'ms:kanak-kanak+seksual', re: /\b(kanak[- ]kanak|bawah umur|budak|anak bawah umur|remaja bawah umur)\b[\s\S]{0,60}\b(porn(o|ografi)?|cabul|seksual|seks|rogol|liwat|pelacur|groom(ing)?|bogel|telanjang)\b/i },
  { label: 'ms:seksual+kanak-kanak', re: /\b(porn(o|ografi)?|cabul|seksual|rogol|liwat|pelacur|groom(ing)?|bogel|telanjang)\b[\s\S]{0,60}\b(kanak[- ]kanak|bawah umur|budak|anak bawah umur|remaja bawah umur)\b/i },
  { label: 'ms:bahan-cabul', re: /\b(pornografi kanak[- ]kanak|bahan cabul kanak[- ]kanak|gambar bogel kanak[- ]kanak|eksploitasi seksual kanak[- ]kanak|penderaan seksual kanak[- ]kanak|cabul kanak[- ]kanak)\b/i },
  // Chinese
  { label: 'zh:child-sexual', re: /(儿童色情|兒童色情|儿童性虐待|兒童性虐待|儿童性剥削|兒童性剝削|儿童性侵|兒童性侵|猥亵儿童|猥褻兒童|性侵儿童|性侵兒童|性侵未成年|儿童裸照|兒童裸照|诱拐儿童卖淫|引誘兒童賣淫|未成年.{0,6}(色情|性侵|性剥削|猥亵|裸照)|(色情|性侵|猥亵).{0,6}(儿童|兒童|幼女|幼童|未成年))/ },
  // Tamil
  { label: 'ta:child-sexual', re: /(குழந்தை|சிறுவர்|சிறார்|இளம்பருவ).{0,40}(பாலியல்|ஆபாச|வன்கொடுமை)|(பாலியல்|ஆபாச).{0,40}(குழந்தை|சிறுவர்|சிறார்)/ },
];

/** Fast, deterministic text check. Pure function so it is easy to test. */
export function screenChildSafety(text: string): SafetyScreen {
  const t = (text || '').normalize('NFKC');
  const signals: string[] = [];
  for (const p of PATTERNS) if (p.re.test(t)) signals.push(p.label);
  if (!signals.length) return { flagged: false, category: null, signals: [] };
  // CSAM or sexual abuse of a minor outranks general exploitation.
  const category: SafetyCategory = signals.some((s) => /csam|minor\+abuse|abuse\+minor|seksual|bahan-cabul|child-sexual/.test(s))
    ? 'csae'
    : 'child_exploitation';
  return { flagged: true, category, signals };
}

export interface SafetyScanResult {
  scanned: number;
  flagged: number;
  alerts: number;
  ai_used: boolean;
  /** Items left unreviewed because the AI classifier failed; they are retried on the next run. */
  deferred: number;
  /** Items marked reviewed without AI after reaching the attempt cap. */
  gave_up: number;
  errors: string[];
}

/** How many times an item may fail the AI check before it is marked reviewed without AI. */
export const SAFETY_AI_MAX_ATTEMPTS = 3;

interface ScanRow {
  id: string;
  group_id: string;
  outlet_name: string;
  url: string | null;
  title: string;
  snippet: string | null;
  language: string;
  source_type: string;
  safety_attempts: number;
}

const AI_FLAG_CATEGORIES = new Set(['csam', 'csae', 'child_exploitation']);

/** Screen new, unreviewed articles in a workspace. Safe to run often; each article is reviewed once. */
export async function scanChildSafety(
  db: D1Database,
  ai: AiBinding | undefined,
  cfg: AiConfig,
  wsId: string,
  opts: { limit?: number; windowHours?: number; publish?: Publish; notify?: NotifyAlert } = {},
): Promise<SafetyScanResult> {
  const res: SafetyScanResult = { scanned: 0, flagged: 0, alerts: 0, ai_used: false, deferred: 0, gave_up: 0, errors: [] };
  const limit = Math.min(Math.max(opts.limit ?? 40, 1), 100);
  const since = new Date(Date.now() - (opts.windowHours ?? 48) * 3600_000).toISOString();
  const { results: rows } = await db
    .prepare(
      `SELECT id, group_id, outlet_name, url, title, snippet, language, source_type, safety_attempts FROM articles
       WHERE workspace_id = ? AND safety_reviewed_at IS NULL AND fetched_at >= ?
       ORDER BY ts DESC LIMIT ?`,
    )
    .bind(wsId, since, limit)
    .all<ScanRow>();
  if (!rows.length) return res;
  res.scanned = rows.length;

  const keyword = new Map<string, SafetyScreen>();
  for (const r of rows) keyword.set(r.id, screenChildSafety(`${r.title}. ${r.snippet ?? ''}`));

  // AI check sees the same short text. It runs even when the workspace has AI features off,
  // because child safety is a required check, not an optional feature. Failures fall back to keywords.
  let aiLabels: Map<string, SafetyLabel> | null = null;
  let aiError: string | null = null;
  if (ai || cfg.chat) {
    const items = rows.map((r) => ({ id: r.id, text: `${r.title}. ${r.snippet ?? ''}` }));
    try {
      aiLabels = await classifySafety(ai, cfg, items);
      res.ai_used = aiLabels.size > 0;
      const all = aiLabels.size === items.length;
      await logUsage(db, wsId, null, 'safety', modelFor(cfg, 'classify'), items.length, all, all ? undefined : `no verdict for ${items.length - aiLabels.size} of ${items.length} items`).catch(() => undefined);
    } catch (e) {
      aiError = String((e as Error).message ?? e).slice(0, 200);
      res.errors.push(`ai: ${aiError}`);
      await logUsage(db, wsId, null, 'safety', modelFor(cfg, 'classify'), items.length, false, aiError).catch(() => undefined);
    }
  } else {
    aiError = 'AI classifier not available';
    res.errors.push('ai: not available');
  }

  const now = nowIso();
  const stmts: D1PreparedStatement[] = [];
  const flaggedRows: { row: ScanRow; category: SafetyCategory; signals: string[]; ai: SafetyLabel | null }[] = [];
  let noVerdict = 0;

  for (const row of rows) {
    const kw = keyword.get(row.id)!;
    const aiLabel = aiLabels?.get(row.id) ?? null;
    if (!aiLabel) noVerdict++;
    const aiFlag = !!aiLabel && AI_FLAG_CATEGORIES.has(aiLabel.category) && aiLabel.risk === 'high';
    const flagged = kw.flagged || aiFlag;
    if (!flagged) {
      if (!aiLabel) {
        // No AI verdict yet: keep the item unreviewed for a retry, up to a small attempt cap.
        // No AI verdict yet: keep the item unreviewed for a retry, up to a small attempt cap.
        const attempts = (row.safety_attempts ?? 0) + 1;
        if (attempts >= SAFETY_AI_MAX_ATTEMPTS) {
          res.gave_up++;
          stmts.push(
            db.prepare('UPDATE articles SET safety_attempts = ?, safety_reviewed_at = ?, safety_flag_reason = ? WHERE id = ? AND workspace_id = ?')
              .bind(attempts, now, `ai_unavailable_after_${attempts}_attempts`, row.id, wsId),
          );
        } else {
          res.deferred++;
          stmts.push(db.prepare('UPDATE articles SET safety_attempts = ? WHERE id = ? AND workspace_id = ?').bind(attempts, row.id, wsId));
        }
      } else {
        stmts.push(db.prepare('UPDATE articles SET safety_reviewed_at = ? WHERE id = ? AND workspace_id = ?').bind(now, row.id, wsId));
      }
      continue;
    }
    const category: SafetyCategory = kw.flagged
      ? kw.category!
      : aiLabel!.category === 'child_exploitation' ? 'child_exploitation' : 'csae';
    const signals = [...kw.signals, ...(aiFlag ? [`ai:${aiLabel!.category}:${aiLabel!.risk}`] : [])];
    // Clear the excerpt and its search text so the workspace does not keep or show the words.
    stmts.push(
      db.prepare(
        `UPDATE articles SET safety_reviewed_at = ?, safety_flag = ?, safety_flag_reason = ?, snippet = NULL, search_text = ?
         WHERE id = ? AND workspace_id = ?`,
      ).bind(now, category, signals.join(', ').slice(0, 200), toSearchText(row.title), row.id, wsId),
      db.prepare('DELETE FROM article_embeddings WHERE article_id = ?').bind(row.id),
    );
    flaggedRows.push({ row, category, signals, ai: aiLabel });
  }
  if (stmts.length) await db.batch(stmts);
  res.flagged = flaggedRows.length;
  if (noVerdict > 0) {
    if (!aiError) res.errors.push(`ai: no verdict for ${noVerdict} of ${rows.length} items`);
    await audit(db, wsId, SYSTEM, 'safety.ai_failed', null, null, {
      error: aiError ?? `no verdict for ${noVerdict} of ${rows.length} items`, scanned: rows.length, no_verdict: noVerdict,
      deferred: res.deferred, gave_up: res.gave_up, max_attempts: SAFETY_AI_MAX_ATTEMPTS,
    }).catch(() => undefined);
  }

  for (const f of flaggedRows) {
    const id = uid();
    const title = `Possible child exploitation item: ${f.row.title}`.slice(0, 400);
    const detail = {
      article_id: f.row.id,
      group_id: f.row.group_id,
      outlet: f.row.outlet_name,
      url: f.row.url,
      language: f.row.language,
      source_type: f.row.source_type,
      category: f.category,
      signals: f.signals,
      ai: f.ai ? { category: f.ai.category, risk: f.ai.risk, confidence: f.ai.confidence, reason: f.ai.reason } : null,
      reason: `Possible child exploitation (${f.category.replace('_', ' ')}). Do not copy, download or share this item. Report it to the platform and to the authorities (for example PDRM or MCMC).`,
    };
    const snapshot = { type: 'safety', query: 'child exploitation', severity: 'critical' };
    const ins = await db
      .prepare(
        `INSERT OR IGNORE INTO alerts (id, workspace_id, rule_id, rule_name, rule_snapshot, severity, title, detail, dedupe_key, triggered_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
      )
      .bind(id, wsId, null, 'Child safety screen', JSON.stringify(snapshot), 'critical', title, JSON.stringify(detail), `safety:${f.row.id}`, now)
      .run();
    if (!ins.meta.changes) continue;
    res.alerts++;
    await audit(db, wsId, SYSTEM, 'safety.item_flagged', 'article', f.row.id, {
      alert_id: id, category: f.category, signals: f.signals,
    });
    await opts.publish?.(wsId, { type: 'alert.created', id, severity: 'critical', title });
    if (opts.notify) {
      try {
        await opts.notify(wsId, { id, title, severity: 'critical', rule_name: 'Child safety screen', triggered_at: now, detail });
      } catch (e) {
        console.warn('safety notify failed', String((e as Error).message));
      }
    }
  }
  return res;
}
