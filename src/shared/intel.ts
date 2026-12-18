// Pure scoring for Emerging Stories intelligence. Heuristic, transparent, testable.
// Inputs are measured counts only; sentiment is analyst-tagged only.
//
// Tuning notes (from a real-feed evaluation, Dec 2026):
// - A new story with no prior-day baseline has velocity 1 (neutral), not articles24.
//   The old rule (articles24 / max(prev,1)) gave every new 2-article story a false "2x".
// - A burst of 2 articles no longer scores the same as a burst of 10: burst scales with volume.
// - Thin stories (under 3 articles, or 1 outlet) are capped, so wire pairs cannot top the list.
// - Risk needs analyst-tagged negative share. Volume alone cannot raise risk above low,
//   except a very large, very wide story (momentum 75+ and spread 60+).

export interface StorySignals {
  articles24: number;      // articles in last 24h
  articlesPrev24: number;  // articles in prior 24h
  articles3h: number;      // articles in last 3h
  outlets24: number;       // distinct outlets in last 24h
  languages24: number;     // distinct languages in last 24h
  negative: number;        // analyst-tagged negative (24h)
  tagged: number;          // analyst-tagged total (24h)
  ageHours: number;        // hours since first seen (whole story)
}

export interface StoryScore {
  momentum: number;        // 0..100
  velocity: number;        // articles24 / articlesPrev24, or 1 when there is no baseline
  spread: number;          // 0..100
  risk: 'low' | 'medium' | 'high' | 'critical';
  phase: 'emerging' | 'growing' | 'peak' | 'cooling';
  why: string[];
}

const clamp = (n: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, n));

export function scoreStory(s: StorySignals): StoryScore {
  // No baseline (prior day = 0) means "new", not "fast": velocity stays neutral at 1.
  const velocity = s.articlesPrev24 > 0 ? s.articles24 / s.articlesPrev24 : 1;
  const recentShare = s.articles24 ? s.articles3h / s.articles24 : 0;
  const negShare = s.tagged ? s.negative / s.tagged : 0;

  // Spread: outlets dominate, language spread adds.
  const spread = clamp(Math.round((Math.min(s.outlets24, 12) / 12) * 70 + (Math.min(s.languages24, 4) / 4) * 30));
  // Momentum: volume (50) + speed (30) + burst (20). Burst scales with volume so a tiny
  // fresh pair cannot match a sustained story.
  const volume = clamp(Math.min(s.articles24, 15) / 15 * 50);
  const speed = clamp(Math.min(velocity, 6) / 6 * 30);
  const burst = clamp(recentShare * (Math.min(s.articles24, 5) / 5) * 20);
  let momentum = clamp(Math.round(volume + speed + burst));
  // Thin-story caps: under 3 articles, or only 1 outlet, cannot rank as strong.
  if (s.articles24 < 3) momentum = Math.min(momentum, 25);
  if (s.outlets24 < 2) momentum = Math.min(momentum, 20);

  const why: string[] = [];
  if (s.articles24) why.push(`${s.articles24} articles in 24h`);
  if (s.articlesPrev24 > 0 && velocity >= 2) why.push(`${velocity.toFixed(1)}x vs prior 24h`);
  if (s.articlesPrev24 === 0 && s.articles24 >= 3) why.push('new in the last 24h (no prior-day baseline)');
  if (s.outlets24 >= 3) why.push(`${s.outlets24} outlets`);
  if (s.languages24 >= 2) why.push(`${s.languages24} languages`);
  if (s.tagged && negShare >= 0.5) why.push(`${Math.round(negShare * 100)}% analyst-tagged negative (${s.negative}/${s.tagged})`);

  // Risk is a routing heuristic, not a prediction. It needs tagged negative share;
  // untagged volume alone stays low unless the story is both huge and very wide.
  let risk: StoryScore['risk'] = 'low';
  const riskPoints = momentum * 0.5 + spread * 0.2 + negShare * 30;
  if (negShare >= 0.6 && s.tagged >= 3 && momentum >= 40) risk = 'critical';
  else if (s.tagged >= 2 && (riskPoints >= 55 || negShare >= 0.5)) risk = 'high';
  else if (s.tagged >= 1 && negShare >= 0.34 && riskPoints >= 30) risk = 'medium';
  else if (s.tagged === 0 && momentum >= 75 && spread >= 60) risk = 'medium';

  const phase: StoryScore['phase'] =
    s.ageHours <= 6 && momentum >= 25 ? 'emerging'
    : recentShare >= 0.5 && velocity >= 1.5 ? 'growing'
    : s.articles3h === 0 && s.articles24 > 0 ? 'cooling'
    : 'peak';

  return { momentum, velocity: Math.round(velocity * 10) / 10, spread, risk, phase, why };
}

export function riskAction(risk: StoryScore['risk']): string {
  if (risk === 'critical') return 'Brief the lead now. Check the linked stories before you respond.';
  if (risk === 'high') return 'Prepare a holding line. Review with the lead today.';
  if (risk === 'medium') return 'Watch closely. Tag sentiment to confirm the tone.';
  return 'Monitor. No action needed now.';
}
